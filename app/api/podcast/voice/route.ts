import { NextRequest, NextResponse } from 'next/server'
import { requireApiUser } from '@/lib/api-auth'
import { aiErrorResponse, aiNotConfigured, aiSpeech, isAiConfigured } from '@/lib/ai'
import { isAiVoice, MAX_SPEECH_CHARS } from '@/lib/podcast-voices'

export const runtime = 'nodejs'
export const maxDuration = 30

// Backup limit for when the database count is missing (its migration not run yet)
// or failing. It is per server instance, so the database limit is the real one.
const BACKUP_PER_MINUTE = 40
const backupCounts = new Map<string, { count: number; resetAt: number }>()

function overBackupLimit(userId: string): boolean {
  const now = Date.now()
  const entry = backupCounts.get(userId)
  if (!entry || now >= entry.resetAt) {
    backupCounts.set(userId, { count: 1, resetAt: now + 60_000 })
    if (backupCounts.size > 5_000) {
      for (const [key, value] of backupCounts) if (now >= value.resetAt) backupCounts.delete(key)
    }
    return false
  }
  entry.count += 1
  return entry.count > BACKUP_PER_MINUTE
}

/** Speaks one piece of a podcast line, at most 200 characters, in an AI voice. */
export async function POST(req: NextRequest) {
  if (!isAiConfigured()) return aiNotConfigured()

  const body = await req.json().catch(() => null) as { text?: unknown; voice?: unknown } | null
  const text = typeof body?.text === 'string' ? body.text.replace(/\s+/g, ' ').trim() : ''
  if (!text || text.length > MAX_SPEECH_CHARS) {
    return NextResponse.json({ error: `Send 1 to ${MAX_SPEECH_CHARS} characters at a time.` }, { status: 400 })
  }
  const voice = body?.voice
  if (!isAiVoice(voice)) return NextResponse.json({ error: 'Choose one of the listed voices.' }, { status: 400 })

  const access = await requireApiUser()
  if (!access.ok) return access.response

  const { data, error } = await access.client.rpc('use_voice_request', { p_chars: text.length })
  if (error) {
    console.error('[voice-limit]', error.message)
    if (overBackupLimit(access.user.id)) {
      return NextResponse.json({ error: 'You are using AI voices too fast. Please wait a minute.' }, { status: 429 })
    }
  } else if (data === 'minute' || data === 'day') {
    const message = data === 'day'
      ? 'You have used today\'s AI voice time. Switch to Browser voices, or come back tomorrow.'
      : 'You are using AI voices too fast. Please wait a minute.'
    return NextResponse.json({ error: message }, { status: 429 })
  }

  try {
    const audio = await aiSpeech(text, voice)
    return new NextResponse(audio, {
      headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'private, no-store' },
    })
  } catch (speechError) {
    return aiErrorResponse(speechError)
  }
}
