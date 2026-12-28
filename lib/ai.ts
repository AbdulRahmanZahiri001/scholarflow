import 'server-only'

import Groq, { APIError } from 'groq-sdk'
import type { ChatCompletionChunk, ChatCompletionCreateParamsBase, ChatCompletionMessageParam } from 'groq-sdk/resources/chat/completions'
import { NextResponse } from 'next/server'
import { estimateTokens, parseJsonObject, stripThinking } from './ai-text'

// Both can be changed in the hosting settings without a new release.
const MAIN_MODEL = process.env.GROQ_MODEL || 'qwen/qwen3.8-27b'
// Used when the main model is busy, removed or failing. Groq counts its limits separately.
const BACKUP_MODEL = process.env.GROQ_BACKUP_MODEL || 'openai/gpt-oss-120b'

export const AI_MODELS = [MAIN_MODEL, BACKUP_MODEL]

/**
 * Question and answer together. Groq refuses a single request above the per-minute
 * allowance, which is 8,000 tokens on its free plan. Raise this on a paid plan.
 */
export const TOKENS_PER_REQUEST = Math.max(4_000, Number(process.env.AI_TOKENS_PER_REQUEST) || 7_500)

/** How many characters of student material fit next to an answer of this size. */
export function materialBudget(answerTokens: number, promptTokens = 700): number {
  return Math.max(2_000, Math.floor((TOKENS_PER_REQUEST - answerTokens - promptTokens) * 3.5))
}

const MAX_WAIT_MS = 8_000

export type AiFailure = 'busy' | 'key' | 'too-long' | 'invalid' | 'unavailable'

export class AiError extends Error {
  constructor(readonly reason: AiFailure, detail: string) {
    super(detail)
  }
}

export interface AiRequest {
  messages: ChatCompletionMessageParam[]
  /** Room for the answer, and for the thinking when that is on */
  maxTokens: number
  temperature?: number
  /** Slower, better answers for hard questions */
  think?: boolean
  json?: boolean
  /** Only this model, without a backup. Used by the live test. */
  model?: string
  signal?: AbortSignal
}

let client: Groq | null = null
function groq(): Groq {
  client ??= new Groq({ apiKey: process.env.GROQ_API_KEY, maxRetries: 0, timeout: 50_000 })
  return client
}

export function isAiConfigured(): boolean {
  return Boolean(process.env.GROQ_API_KEY)
}

type ReasoningParams = Pick<ChatCompletionCreateParamsBase, 'reasoning_effort' | 'reasoning_format' | 'include_reasoning'>

function reasoning(model: string, think: boolean): ReasoningParams {
  if (model.startsWith('qwen/')) return { reasoning_effort: think ? 'default' : 'none', reasoning_format: 'hidden' }
  if (model.startsWith('openai/gpt-oss')) return { reasoning_effort: think ? 'medium' : 'low', include_reasoning: false }
  return {}
}

function buildParams(model: string, request: AiRequest, withReasoning: boolean) {
  const question = request.messages.reduce((sum, message) => sum + estimateTokens(String(message.content ?? '')) + 4, 0)
  return {
    model,
    messages: request.messages,
    temperature: request.temperature ?? 0.4,
    max_completion_tokens: Math.max(400, Math.min(request.maxTokens, TOKENS_PER_REQUEST - question)),
    ...(request.json && { response_format: { type: 'json_object' as const } }),
    ...(withReasoning && reasoning(model, request.think ?? false)),
  }
}

function toAiError(error: unknown): AiError {
  if (error instanceof AiError) return error
  const detail = error instanceof Error ? error.message : String(error)
  if (error instanceof APIError) {
    if (error.status === 401 || error.status === 403) return new AiError('key', detail)
    if (error.status === 429) return new AiError('busy', detail)
    if (error.status === 413) return new AiError('too-long', detail)
  }
  return new AiError('unavailable', detail)
}

function retryAfterMs(error: unknown): number {
  const headers = (error as { headers?: Headers | Record<string, string> }).headers
  const value = headers instanceof Headers ? headers.get('retry-after') : headers?.['retry-after']
  const seconds = Number(value)
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 2_000
}

/** Tries the main model, then the backup, then waits once if both are only busy for a moment. */
async function withModels<T>(request: AiRequest, call: (params: ReturnType<typeof buildParams>) => Promise<T>): Promise<T> {
  let lastError: unknown
  let shortestWait = Infinity

  for (let round = 0; round < 2; round++) {
    for (const model of request.model ? [request.model] : AI_MODELS) {
      for (const withReasoning of [true, false]) {
        try {
          return await call(buildParams(model, request, withReasoning))
        } catch (error) {
          if (request.signal?.aborted) throw error
          lastError = error
          const status = error instanceof APIError ? error.status : undefined
          console.error(`[ai] ${model} failed with ${status ?? 'no status'}:`, error instanceof Error ? error.message : error)
          if (status === 401 || status === 403) throw toAiError(error)
          if (status === 429) shortestWait = Math.min(shortestWait, retryAfterMs(error))
          // A model that does not know the thinking settings still works without them
          if (!(status === 400 && /reasoning/i.test((error as Error).message))) break
        }
      }
    }
    if (shortestWait > MAX_WAIT_MS) break
    await new Promise((resolve) => setTimeout(resolve, shortestWait))
    shortestWait = Infinity
  }
  throw toAiError(lastError)
}

export async function aiText(request: AiRequest): Promise<string> {
  return withModels(request, async (params) => {
    const completion = await groq().chat.completions.create({ ...params, stream: false }, { signal: request.signal })
    const text = stripThinking(completion.choices[0]?.message?.content ?? '').trim()
    if (!text) throw new AiError('invalid', 'The AI returned an empty answer')
    return text
  })
}

/** Runs the check inside the retry, so an unusable answer moves on to the backup model. */
export async function aiJson<T>(request: AiRequest, check: (value: Record<string, unknown>) => T): Promise<T> {
  return withModels({ ...request, json: true }, async (params) => {
    const completion = await groq().chat.completions.create({ ...params, stream: false }, { signal: request.signal })
    try {
      return check(parseJsonObject(completion.choices[0]?.message?.content ?? ''))
    } catch (error) {
      throw new AiError('invalid', error instanceof Error ? error.message : 'The AI returned invalid data')
    }
  })
}

export async function aiStream(request: AiRequest): Promise<AsyncIterable<ChatCompletionChunk>> {
  return withModels(request, (params) => groq().chat.completions.create({ ...params, stream: true }, { signal: request.signal }))
}

const FAILURES: Record<AiFailure, [status: number, message: string]> = {
  busy: [429, 'The AI is very busy right now. Please try again in a minute.'],
  key: [503, 'The AI is not available right now. Please tell support.'],
  'too-long': [413, 'This is too much text for one request. Try a shorter part.'],
  invalid: [502, 'The AI gave an unusable answer. Please try again.'],
  unavailable: [503, 'The AI is not available right now. Please try again soon.'],
}

/** Students see a clear message; the details stay in the server log. */
export function aiErrorResponse(error: unknown): NextResponse {
  const failure = toAiError(error)
  console.error('[ai] request failed:', failure.reason, failure.message)
  const [status, message] = FAILURES[failure.reason]
  return NextResponse.json({ error: message }, { status })
}

export const aiNotConfigured = () => NextResponse.json({ error: 'AI service not configured' }, { status: 503 })

// Groq's text-to-speech for the podcast hosts. Can be changed in the hosting settings.
const VOICE_MODEL = process.env.GROQ_VOICE_MODEL || 'canopylabs/orpheus-v1-english'

/** Speaks up to 200 characters in one of the AI voices and returns WAV audio. */
export async function aiSpeech(text: string, voice: string): Promise<ArrayBuffer> {
  try {
    const response = await groq().audio.speech.create({
      model: VOICE_MODEL,
      voice,
      input: text,
      response_format: 'wav',
    })
    return await response.arrayBuffer()
  } catch (error) {
    throw toAiError(error)
  }
}
