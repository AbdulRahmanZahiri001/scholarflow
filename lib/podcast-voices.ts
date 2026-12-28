// Picks the two most natural English voices the browser offers for the podcast
// hosts: Alex (a woman's voice) and Jordan (a man's voice).

export interface VoiceInfo {
  name: string
  lang: string
  localService: boolean
}

// Words browsers put in the names of their newer, human-sounding voices.
const NATURAL = /\b(natural|neural|premium|enhanced|online|wavenet|studio)\b/i

// Novelty and old robotic voices that sound fake in a conversation.
const NOVELTY = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|eddy|flo|fred|good news|grandma|grandpa|jester|junior|kathy|organ|ralph|reed|rocko|sandy|shelley|superstar|trinoids|whisper|wobble|zarvox)\b/i

// Known voices by sex, best first. Browsers do not report a voice's sex.
const WOMEN = ['ava', 'emma', 'aria', 'jenny', 'zoe', 'allison', 'samantha', 'michelle', 'sonia', 'libby', 'serena', 'susan', 'karen', 'moira', 'tessa', 'fiona', 'victoria', 'zira', 'google us english', 'google uk english female']
const MEN = ['andrew', 'brian', 'guy', 'christopher', 'eric', 'evan', 'nathan', 'ryan', 'tom', 'aaron', 'daniel', 'rishi', 'oliver', 'arthur', 'david', 'mark', 'google uk english male']

function rank(voice: VoiceInfo, names: string[]): number {
  const name = voice.name.toLowerCase()
  const index = names.findIndex(known => new RegExp(`\\b${known}\\b`).test(name))
  if (index < 0) return -1
  let score = 100 - index
  if (NATURAL.test(voice.name)) score += 200
  if (!voice.localService) score += 20
  if (voice.lang.toLowerCase().startsWith('en-us')) score += 10
  return score
}

function best<T extends VoiceInfo>(pool: T[], names: string[], exclude?: T | null): T | null {
  let choice: T | null = null
  let top = -1
  for (const voice of pool) {
    if (voice === exclude) continue
    const score = rank(voice, names)
    if (score > top) {
      top = score
      choice = voice
    }
  }
  return choice
}

/** English voices worth offering, the most natural first. */
export function listBrowserVoices<T extends VoiceInfo>(voices: T[]): T[] {
  const seen = new Set<string>()
  const english = voices.filter(voice => {
    if (!voice.lang.toLowerCase().startsWith('en') || NOVELTY.test(voice.name) || seen.has(voice.name)) return false
    seen.add(voice.name)
    return true
  })
  const score = (voice: T) => Math.max(rank(voice, WOMEN), rank(voice, MEN), NATURAL.test(voice.name) ? 200 : 0)
  return english
    .map((voice, index) => ({ voice, index, score: score(voice) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(item => item.voice)
}

export function pickHostVoices<T extends VoiceInfo>(voices: T[]): [T | null, T | null] {
  if (voices.length === 0) return [null, null]
  const english = voices.filter(voice => voice.lang.toLowerCase().startsWith('en') && !NOVELTY.test(voice.name))
  const pool = english.length ? english : voices

  const alex = best(pool, WOMEN)
  const jordan = best(pool, MEN, alex)
    ?? pool.find(voice => voice !== alex && NATURAL.test(voice.name))
    ?? pool.find(voice => voice !== alex)
    ?? null
  return [alex ?? pool.find(voice => voice !== jordan) ?? null, jordan]
}

// AI voices from Groq's text-to-speech. Each request takes at most 200 characters.
export const AI_VOICES = [
  { id: 'hannah', name: 'Hannah', kind: 'Woman' },
  { id: 'diana', name: 'Diana', kind: 'Woman' },
  { id: 'autumn', name: 'Autumn', kind: 'Woman' },
  { id: 'austin', name: 'Austin', kind: 'Man' },
  { id: 'daniel', name: 'Daniel', kind: 'Man' },
  { id: 'troy', name: 'Troy', kind: 'Man' },
] as const

export type AiVoiceId = (typeof AI_VOICES)[number]['id']
export const AI_VOICE_IDS = AI_VOICES.map(voice => voice.id) as readonly AiVoiceId[]
export const MAX_SPEECH_CHARS = 200

export function isAiVoice(value: unknown): value is AiVoiceId {
  return typeof value === 'string' && (AI_VOICE_IDS as readonly string[]).includes(value)
}

/** Splits text into pieces of at most `max` characters, at sentence ends where it can. */
export function splitForSpeech(text: string, max = MAX_SPEECH_CHARS): string[] {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const sentences = clean.match(/[^.!?…]+(?:[.!?…]+["')\]]*|$)\s*/g) ?? [clean]

  const pieces: string[] = []
  let current = ''
  const push = () => {
    if (current.trim()) pieces.push(current.trim())
    current = ''
  }

  for (const sentence of sentences) {
    if ((current + sentence).trim().length <= max) {
      current += sentence
      continue
    }
    push()
    if (sentence.trim().length <= max) {
      current = sentence
      continue
    }
    // A sentence longer than the limit breaks at commas, then at spaces.
    for (const word of sentence.split(/(?<=[,;:])\s+|\s+/)) {
      if (word.length > max) {
        push()
        for (let start = 0; start < word.length; start += max) pieces.push(word.slice(start, start + max))
        continue
      }
      if ((current ? `${current} ${word}` : word).length > max) push()
      current = current ? `${current} ${word}` : word
    }
  }
  push()
  return pieces
}
