'use client'

import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { toast } from 'sonner'
import {
  Headphones, Play, Pause, SkipForward, SkipBack, Volume2,
  Loader2, Sparkles, FileText, Check, AlertCircle, Music,
  Upload, ClipboardPaste, Mic, Radio, ChevronDown,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/lib/app-store'
import { useAuth } from '@/lib/auth-context'
import { extractDocumentText } from '@/lib/client-document-extractor'
import {
  SERIES_EPISODE_OPTIONS, getPodcastStudio, isPodcastPageOpen, trackPodcastPage,
  updatePodcastStudio, usePodcastStudio, type PodcastStudioState, type SeriesEpisodeCount,
} from '@/lib/podcast-studio'
import {
  AI_VOICES, AI_VOICE_IDS, listBrowserVoices, pickHostVoices, splitForSpeech, type AiVoiceId,
} from '@/lib/podcast-voices'
import { PREFERENCE_KEYS, useChoicePreference } from '@/lib/preferences'
import type { AudioStudyItem, PodcastLine } from '@/lib/types'

const EMPTY_ITEM: AudioStudyItem = {
  id: '__empty__',
  title: 'No episode selected',
  status: 'ready',
  createdAt: new Date(0),
}

const LARGE_DOCUMENT_BYTES = 5 * 1024 * 1024
const MAX_PODCAST_SOURCE_CHARS = 12_000
const MIN_PODCAST_SECTION_CHARS = 2_400
const GEN_STEPS = ['Reading your content…', 'Writing the script…', 'Polishing dialogue…', 'Almost ready…']
const GEN_PART_MS = 28_000
const VOICE_ENGINES = ['ai', 'browser'] as const
type VoiceEngine = (typeof VOICE_ENGINES)[number]
// Spoken audio kept in memory, so replaying a part of an episode costs nothing
const MAX_CACHED_PIECES = 80

function formatFileSize(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function samplePodcastSection(section: string): string {
  if (section.length <= MAX_PODCAST_SOURCE_CHARS) return section

  const separator = '\n\nAdditional material from this section:\n\n'
  const excerptLength = Math.floor((MAX_PODCAST_SOURCE_CHARS - separator.length * 2) / 3)
  const middleStart = Math.max(excerptLength, Math.floor((section.length - excerptLength) / 2))

  return [
    section.slice(0, excerptLength),
    section.slice(middleStart, middleStart + excerptLength),
    section.slice(-excerptLength),
  ].join(separator)
}

function createPodcastSections(source: string, requestedCount: SeriesEpisodeCount): string[] {
  const normalized = source.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  const usefulEpisodeCount = Math.max(1, Math.floor(normalized.length / MIN_PODCAST_SECTION_CHARS))
  const episodeCount = Math.min(requestedCount, usefulEpisodeCount)

  if (episodeCount === 1) return [normalized.slice(0, MAX_PODCAST_SOURCE_CHARS)]

  const sectionLength = Math.ceil(normalized.length / episodeCount)
  return Array.from({ length: episodeCount }, (_, index) => {
    const start = index * sectionLength
    const end = Math.min(normalized.length, start + sectionLength)
    return samplePodcastSection(normalized.slice(start, end).trim())
  }).filter(section => section.length >= 50)
}

/** One spoken piece: a whole line for browser voices, up to 200 characters for AI voices. */
interface Piece {
  line: number
  speaker: PodcastLine['speaker']
  text: string
}

class VoiceError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

// ─── Waveform bars ───────────────────────────────────────────────────────────
const BARS = Array.from({ length: 52 }, (_, i) => Math.round(20 + Math.sin(i * 0.7) * 14 + (i * 5 % 11)))

// ─── Host avatar ─────────────────────────────────────────────────────────────
function HostBadge({ host, active }: { host: 'HOST_1' | 'HOST_2'; active: boolean }) {
  return (
    <span className={cn(
      'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide shrink-0',
      host === 'HOST_1'
        ? active ? 'bg-emerald-500 text-white' : 'bg-emerald-100 text-emerald-700'
        : active ? 'bg-blue-500 text-white' : 'bg-blue-100 text-blue-700',
    )}>
      <Mic className="h-2.5 w-2.5" />
      {host === 'HOST_1' ? 'Alex' : 'Jordan'}
    </span>
  )
}

// ─── Main component ──────────────────────────────────────────────────────────
export default function AudioStudyPage() {
  const router = useRouter()
  const { user } = useAuth()
  const { notes, audioItems, addAudioItems, getNoteContent, dataMode } = useAppStore()

  // Choices and a running generation live outside the page, so they survive a
  // visit to another page.
  const owner = user?.id ?? 'demo'
  const studio = usePodcastStudio(owner)
  const setStudio = useCallback(
    (patch: Partial<Omit<PodcastStudioState, 'owner'>>) => updatePodcastStudio(owner, patch),
    [owner],
  )
  const { selectedNote, pasteText, episodeCount, generating } = studio
  const tab = studio.source
  const pdfFile = studio.document

  useEffect(() => trackPodcastPage(), [])

  // Player state
  const activeItem = audioItems.find(i => i.id === studio.activeId) ?? audioItems[0] ?? EMPTY_ITEM
  const isEmpty = activeItem.id === EMPTY_ITEM.id

  const [playing, setPlaying] = useState(false)
  const [loadingVoice, setLoadingVoice] = useState(false)
  const [playError, setPlayError] = useState<string | null>(null)
  const [segIndex, setSegIndex] = useState(0)
  const [volume, setVolume] = useState(80)
  const [showTranscript, setShowTranscript] = useState(false)
  const volumeRef = useRef(0.8)
  const segRef = useRef(0)
  const pieceRef = useRef(0)
  const playingRef = useRef(false)
  // Each start or stop gets a new number; callbacks from an older one do nothing
  const runRef = useRef(0)
  const keepaliveRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const restartRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const audioPieceRef = useRef(-1)
  const cacheRef = useRef(new Map<string, Promise<string>>())
  const transcriptRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Voices
  const [enginePreference, setEngine] = useChoicePreference<VoiceEngine>(PREFERENCE_KEYS.podcastVoices, VOICE_ENGINES, 'ai')
  const aiAvailable = dataMode === 'database'
  const engine: VoiceEngine = aiAvailable ? enginePreference : 'browser'
  const [aiHost1, setAiHost1] = useChoicePreference<AiVoiceId>(PREFERENCE_KEYS.podcastHost1, AI_VOICE_IDS, 'hannah')
  const [aiHost2, setAiHost2] = useChoicePreference<AiVoiceId>(PREFERENCE_KEYS.podcastHost2, AI_VOICE_IDS, 'austin')
  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([])
  const browserChoices = useMemo(() => listBrowserVoices(browserVoices), [browserVoices])
  const browserNames = useMemo(() => browserChoices.map(voice => voice.name), [browserChoices])
  const [autoHost1, autoHost2] = useMemo(() => pickHostVoices(browserChoices), [browserChoices])
  const [browserHost1, setBrowserHost1] = useChoicePreference(PREFERENCE_KEYS.podcastBrowserHost1, browserNames, autoHost1?.name ?? '')
  const [browserHost2, setBrowserHost2] = useChoicePreference(PREFERENCE_KEYS.podcastBrowserHost2, browserNames, autoHost2?.name ?? '')

  const dialogue = useMemo(() => activeItem.dialogue ?? [], [activeItem.dialogue])
  const pieces = useMemo<Piece[]>(() => dialogue.flatMap((line, index) => engine === 'ai'
    ? splitForSpeech(line.text).map(text => ({ line: index, speaker: line.speaker, text }))
    : [{ line: index, speaker: line.speaker, text: line.text }],
  ), [dialogue, engine])

  // The playback callbacks read the latest choices through these
  const playbackRef = useRef({ pieces, engine, aiHost1, aiHost2, voice1: null as SpeechSynthesisVoice | null, voice2: null as SpeechSynthesisVoice | null })
  // The line to start again from once a new voice choice is in place
  const resumeLineRef = useRef<number | null>(null)
  const startFromRef = useRef<(line: number) => void>(() => {})
  useEffect(() => {
    playbackRef.current = {
      pieces,
      engine,
      aiHost1,
      aiHost2,
      voice1: browserChoices.find(voice => voice.name === browserHost1) ?? autoHost1,
      voice2: browserChoices.find(voice => voice.name === browserHost2) ?? autoHost2,
    }
    const line = resumeLineRef.current
    if (line !== null) {
      resumeLineRef.current = null
      startFromRef.current(line)
    }
  }, [pieces, engine, aiHost1, aiHost2, browserChoices, browserHost1, browserHost2, autoHost1, autoHost2])

  // Generation progress, worked out from when the current part started
  const [now, setNow] = useState(0)
  useEffect(() => {
    if (!generating) return
    const tick = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(tick)
  }, [generating])
  const partElapsed = Math.max(0, now - studio.partStartedAt)
  const genProgress = generating
    ? ((studio.part - 1 + Math.min(0.92, partElapsed / GEN_PART_MS)) / studio.total) * 100
    : 0
  const genStep = Math.min(GEN_STEPS.length - 1, Math.floor((partElapsed / GEN_PART_MS) * GEN_STEPS.length))

  const isLargeDocument = (pdfFile?.size ?? 0) >= LARGE_DOCUMENT_BYTES

  // Load voices (async on some browsers)
  useEffect(() => {
    if (!('speechSynthesis' in window)) return
    function load() { setBrowserVoices(window.speechSynthesis.getVoices()) }
    const first = setTimeout(load, 0)
    window.speechSynthesis.onvoiceschanged = load
    return () => {
      clearTimeout(first)
      window.speechSynthesis.onvoiceschanged = null
    }
  }, [])

  // ── Playback helpers ──────────────────────────────────────────────────────
  const stopAll = useCallback(() => {
    runRef.current += 1
    playingRef.current = false
    setPlaying(false)
    setLoadingVoice(false)
    if (restartRef.current) { clearTimeout(restartRef.current); restartRef.current = null }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
    audioRef.current?.pause()
  }, [])

  const finished = useCallback(() => {
    runRef.current += 1
    playingRef.current = false
    setPlaying(false)
    setLoadingVoice(false)
    segRef.current = 0
    pieceRef.current = 0
    audioPieceRef.current = -1
    setSegIndex(0)
  }, [])

  // Stop and free the spoken audio when the page closes
  useEffect(() => {
    const cache = cacheRef.current
    return () => {
      stopAll()
      if (keepaliveRef.current) clearInterval(keepaliveRef.current)
      for (const pending of cache.values()) pending.then(url => URL.revokeObjectURL(url), () => {})
      cache.clear()
    }
  }, [stopAll])

  // Chrome bug: speechSynthesis silently pauses after ~15 s — keep it awake
  useEffect(() => {
    if (playing && engine === 'browser') {
      keepaliveRef.current = setInterval(() => {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume()
        }
      }, 10_000)
    } else {
      if (keepaliveRef.current) { clearInterval(keepaliveRef.current); keepaliveRef.current = null }
    }
    return () => { if (keepaliveRef.current) { clearInterval(keepaliveRef.current); keepaliveRef.current = null } }
  }, [playing, engine])

  /** Browser voices: each line starts the next when it ends. */
  const speakBrowserFrom = useCallback((startLine: number, run: number) => {
    if (!('speechSynthesis' in window)) return
    window.speechSynthesis.cancel()
    const { pieces: list, voice1, voice2 } = playbackRef.current

    function speakLine(index: number) {
      if (run !== runRef.current || !playingRef.current) return
      if (index >= list.length) { finished(); return }

      const piece = list[index]
      const utterance = new SpeechSynthesisUtterance(piece.text)
      const voice = piece.speaker === 'HOST_1' ? voice1 : voice2
      if (voice) {
        utterance.voice = voice
        utterance.lang = voice.lang
      }
      utterance.rate = 1.02
      utterance.volume = volumeRef.current
      utterance.onstart = () => {
        if (run !== runRef.current) return
        pieceRef.current = index
        segRef.current = piece.line
        setSegIndex(piece.line)
      }
      utterance.onend = () => speakLine(index + 1)
      utterance.onerror = (event) => {
        if (event.error === 'interrupted' || event.error === 'canceled') return
        speakLine(index + 1) // skip a broken line and carry on
      }
      window.speechSynthesis.speak(utterance)
    }

    speakLine(Math.max(0, list.findIndex(piece => piece.line === startLine)))
  }, [finished])

  /** AI voices: fetches each piece once and keeps it for replays. */
  const loadPiece = useCallback((index: number): Promise<string> | null => {
    const { pieces: list, aiHost1: host1, aiHost2: host2 } = playbackRef.current
    const piece = list[index]
    if (!piece) return null
    const voice = piece.speaker === 'HOST_1' ? host1 : host2
    const key = `${voice}|${piece.text}`
    const cache = cacheRef.current
    const cached = cache.get(key)
    if (cached) return cached

    const pending = fetch('/api/podcast/voice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: piece.text, voice }),
    }).then(async response => {
      if (!response.ok) {
        const data = await response.json().catch(() => ({})) as { error?: string }
        throw new VoiceError(data.error || 'The AI voice could not be loaded.', response.status)
      }
      return URL.createObjectURL(await response.blob())
    })
    pending.catch(() => { if (cache.get(key) === pending) cache.delete(key) })
    cache.set(key, pending)

    if (cache.size > MAX_CACHED_PIECES) {
      const [oldestKey, oldest] = cache.entries().next().value as [string, Promise<string>]
      cache.delete(oldestKey)
      oldest.then(url => URL.revokeObjectURL(url), () => {})
    }
    return pending
  }, [])

  const playAiFrom = useCallback((startIndex: number, run: number) => {
    async function playPiece(index: number) {
      const list = playbackRef.current.pieces
      if (run !== runRef.current || !playingRef.current) return
      if (index >= list.length) { finished(); return }

      const piece = list[index]
      pieceRef.current = index
      segRef.current = piece.line
      setSegIndex(piece.line)

      let url: string
      try {
        setLoadingVoice(true)
        url = await loadPiece(index)!
      } catch (error) {
        if (run !== runRef.current) return
        stopAll()
        setPlayError(error instanceof Error ? error.message : 'The AI voice could not be loaded.')
        return
      } finally {
        if (run === runRef.current) setLoadingVoice(false)
      }
      if (run !== runRef.current || !playingRef.current) return

      // Fetch the next pieces while this one plays
      void loadPiece(index + 1)?.catch(() => {})
      void loadPiece(index + 2)?.catch(() => {})

      const audio = audioRef.current ?? (audioRef.current = new Audio())
      audio.src = url
      audio.volume = volumeRef.current
      audioPieceRef.current = index
      audio.onended = () => { if (run === runRef.current) void playPiece(index + 1) }
      try {
        await audio.play()
      } catch {
        if (run !== runRef.current) return
        stopAll()
        setPlayError('Your browser blocked the sound. Press play again.')
      }
    }

    void playPiece(startIndex)
  }, [finished, loadPiece, stopAll])

  const startFrom = useCallback((line: number) => {
    runRef.current += 1
    const run = runRef.current
    playingRef.current = true
    setPlaying(true)
    setPlayError(null)
    if (playbackRef.current.engine === 'ai') {
      const index = Math.max(0, playbackRef.current.pieces.findIndex(piece => piece.line === line))
      playAiFrom(index, run)
    } else {
      speakBrowserFrom(line, run)
    }
  }, [playAiFrom, speakBrowserFrom])
  useEffect(() => { startFromRef.current = startFrom }, [startFrom])

  // A different episode, picked here or finished generating, starts from the top
  const [playerFor, setPlayerFor] = useState(activeItem.id)
  if (playerFor !== activeItem.id) {
    setPlayerFor(activeItem.id)
    setPlaying(false)
    setLoadingVoice(false)
    setPlayError(null)
    setSegIndex(0)
    setShowTranscript(false)
  }
  useEffect(() => {
    runRef.current += 1
    playingRef.current = false
    resumeLineRef.current = null
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    audioRef.current?.pause()
    audioPieceRef.current = -1
    segRef.current = 0
    pieceRef.current = 0
  }, [activeItem.id])

  function togglePlay() {
    if (isEmpty || activeItem.status !== 'ready' || !dialogue.length) return
    if (engine === 'browser' && !('speechSynthesis' in window)) {
      setPlayError('This browser cannot play browser voices. Open ScholarFlow in Chrome, Safari, or Edge.')
      return
    }

    if (playing) {
      if (engine === 'ai') {
        // Pause in the middle of the piece; play carries on from the same spot
        playingRef.current = false
        setPlaying(false)
        audioRef.current?.pause()
      } else {
        stopAll()
      }
      return
    }

    const audio = audioRef.current
    if (engine === 'ai' && audio && audioPieceRef.current === pieceRef.current && audio.currentTime > 0 && !audio.ended) {
      playingRef.current = true
      setPlaying(true)
      setPlayError(null)
      audio.volume = volumeRef.current
      void audio.play().catch(() => startFrom(segRef.current))
      return
    }
    startFrom(segRef.current >= dialogue.length ? 0 : segRef.current)
  }

  function jumpTo(line: number) {
    const wasPlaying = playing
    stopAll()
    audioPieceRef.current = -1
    segRef.current = line
    setSegIndex(line)
    if (wasPlaying) startFrom(line)
  }

  function skipBack() {
    if (!dialogue.length) return
    jumpTo(Math.max(0, segRef.current - 2))
  }

  function skipForward() {
    if (!dialogue.length) return
    jumpTo(Math.min(dialogue.length - 1, segRef.current + 2))
  }

  function changeVolume(value: number) {
    setVolume(value)
    volumeRef.current = value / 100
    // AI voices change at once. A browser voice keeps its volume until it is
    // spoken again, so the current line starts over at the new volume.
    if (audioRef.current) audioRef.current.volume = value / 100
    if (playingRef.current && engine === 'browser') {
      if (restartRef.current) clearTimeout(restartRef.current)
      restartRef.current = setTimeout(() => {
        restartRef.current = null
        if (playingRef.current) startFrom(segRef.current)
      }, 150)
    }
  }

  function selectItem(item: AudioStudyItem) {
    if (item.status !== 'ready' || item.id === activeItem.id) return
    setStudio({ activeId: item.id })
  }

  // A different voice starts the current line again with the new voice
  function changeVoices(change: () => void) {
    const wasPlaying = playingRef.current
    stopAll()
    audioPieceRef.current = -1
    resumeLineRef.current = wasPlaying ? segRef.current : null
    setPlayError(null)
    change()
  }

  // Auto-scroll transcript
  useEffect(() => {
    if (!showTranscript || !transcriptRef.current) return
    const el = transcriptRef.current.querySelector(`[data-seg="${segIndex}"]`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [segIndex, showTranscript])

  // ── Generation ────────────────────────────────────────────────────────────
  function selectDocument(file: File | null) {
    setStudio({
      document: file,
      episodeCount: file && file.size >= LARGE_DOCUMENT_BYTES ? 3 : 1,
      error: null,
      success: null,
    })
  }

  async function generate() {
    // Runs to the end even if the student opens another page meanwhile
    const generatedItems: AudioStudyItem[] = []
    let saveAttempted = false
    const set = setStudio
    const source = tab
    const noteId = selectedNote
    const file = pdfFile
    const pasted = pasteText
    const requested = episodeCount

    set({ generating: true, part: 1, total: 1, partStartedAt: Date.now(), error: null, success: null })

    const tellIfAway = (message: string, failed: boolean) => {
      if (isPodcastPageOpen()) return
      const action = { label: 'Open', onClick: () => router.push('/audio') }
      if (failed) toast.error('Your podcast could not be finished', { description: message, action })
      else toast.success('Your podcast is ready', { description: message, action })
    }

    try {
      let text = ''
      let title = ''

      if (source === 'note') {
        const note = notes.find(n => n.id === noteId)
        if (!note) throw new Error('Select a note first')
        text = await getNoteContent(note)
        title = note.title
      } else if (source === 'pdf') {
        if (!file) throw new Error('Upload a PDF first')
        text = (await extractDocumentText(file)).text
        title = file.name.replace(/\.[^.]+$/, '')
      } else {
        text = pasted.trim()
        title = text.split('\n')[0].slice(0, 60) || 'Pasted content'
      }

      if (!text || text.length < 50) throw new Error('Not enough text to generate a podcast')

      const requestedCount = source === 'pdf' && file && file.size >= LARGE_DOCUMENT_BYTES ? requested : 1
      const sections = createPodcastSections(text, requestedCount)
      set({ total: sections.length })

      for (let index = 0; index < sections.length; index += 1) {
        const part = index + 1
        const partTitle = sections.length > 1 ? `${title} — Part ${part} of ${sections.length}` : title

        set({ part, partStartedAt: Date.now() })

        const res = await fetch('/api/podcast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ source: sections[index], title: partTitle }),
        })
        let data: { error?: string; dialogue?: PodcastLine[]; script?: string; duration?: number }
        try {
          data = await res.json()
        } catch {
          const raw = await res.text().catch(() => '')
          throw new Error(
            res.status === 504 || res.status === 524
              ? 'The AI took too long to respond. Try a shorter text or use Paste Text with a smaller excerpt.'
              : raw.trim().slice(0, 120) || `Episode ${part} generation failed (${res.status})`
          )
        }
        if (!res.ok) throw new Error(data.error || `Episode ${part} generation failed`)

        generatedItems.push({
          id: crypto.randomUUID(),
          title: sections.length > 1 ? partTitle : `${title} — Podcast`,
          sourceNoteId: source === 'note' ? noteId ?? undefined : undefined,
          sourceType: source === 'paste' ? 'text' : source,
          sourceName: title,
          duration: data.duration,
          script: data.script,
          dialogue: data.dialogue,
          status: 'ready',
          createdAt: new Date(),
        })
      }

      saveAttempted = true
      await addAudioItems(generatedItems)

      const savedLocation = dataMode === 'database' ? 'to your account' : 'in this browser'
      const message = generatedItems.length > 1
        ? `${generatedItems.length}-part podcast series created and saved ${savedLocation}. Start with Part 1.`
        : `Episode ready and saved ${savedLocation}. Hit play.`
      set({
        activeId: generatedItems[0].id,
        success: message,
        selectedNote: null,
        document: null,
        pasteText: '',
        episodeCount: 1,
      })
      tellIfAway(generatedItems[0].title, false)
      setTimeout(() => {
        if (getPodcastStudio(owner).success === message) set({ success: null })
      }, 7000)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Generation failed'
      let shown = message
      if (generatedItems.length > 0 && !saveAttempted) {
        try {
          await addAudioItems(generatedItems)
          set({ activeId: generatedItems[0].id })
          shown = `${generatedItems.length} completed episode${generatedItems.length === 1 ? '' : 's'} saved, but the series stopped: ${message}`
        } catch (saveError) {
          const saveMessage = saveError instanceof Error ? saveError.message : 'Database save failed'
          shown = `${generatedItems.length} episode${generatedItems.length === 1 ? ' was' : 's were'} generated, but could not be saved: ${saveMessage}`
        }
      } else if (saveAttempted) {
        shown = `${generatedItems.length > 1 ? 'Episodes were' : 'The episode was'} generated, but could not be saved: ${message}`
      }
      set({ error: shown })
      tellIfAway(shown, true)
    } finally {
      set({ generating: false })
    }
  }

  // ── Derived ───────────────────────────────────────────────────────────────
  const totalSegs = dialogue.length
  const progress = totalSegs > 0 ? (segIndex / totalSegs) * 100 : 0
  const currentSpeaker = dialogue[segIndex]?.speaker

  function fmt(secs?: number) {
    if (!secs) return '--:--'
    return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
  }

  const canGenerate = !generating && (
    (tab === 'note' && !!selectedNote) ||
    (tab === 'pdf' && !!pdfFile) ||
    (tab === 'paste' && pasteText.trim().length >= 50)
  )

  const selectClass = 'h-8 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 focus:border-emerald-300 focus:outline-none disabled:opacity-50'

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">

      {/* Header */}
      <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="mb-6">
        <div className="flex items-center gap-3 mb-1">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-green-500 shadow-md">
            <Radio className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">AI Podcast Studio</h1>
            <p className="text-sm text-slate-500">Turn any PDF, note, or text into a 2-host podcast episode</p>
          </div>
        </div>
      </motion.div>

      {/* Hosts banner */}
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}
        className="mb-6 rounded-2xl bg-gradient-to-r from-emerald-700 to-emerald-600 p-4 text-white flex items-center gap-4">
        <div className="flex items-center gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20 text-base font-bold">A</div>
          <div>
            <p className="text-xs font-semibold opacity-70">Host 1</p>
            <p className="text-sm font-bold">Alex</p>
          </div>
        </div>
        <div className="flex-1 flex justify-center">
          <div className="flex items-center gap-1">
            {[4, 8, 12, 8, 16, 8, 12, 8, 4].map((h, i) => (
              <div key={i} className="w-1 rounded-full bg-white/50" style={{ height: h }} />
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div>
            <p className="text-xs font-semibold opacity-70 text-right">Host 2</p>
            <p className="text-sm font-bold text-right">Jordan</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20 text-base font-bold">J</div>
        </div>
        <p className="hidden sm:block ml-4 text-xs text-white/60 max-w-xs">
          Two AI hosts have a real conversation about your material · {engine === 'ai' ? 'AI voices' : 'Browser voices'}
        </p>
      </motion.div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">

        {/* ── Player ────────────────────────────────────────────────────── */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="min-w-0 space-y-4 lg:col-span-2">
          <Card>
            <CardContent className="p-6">
              {/* Episode info */}
              <div className="mb-5 flex items-center gap-4">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-green-500 shadow-lg">
                  <Headphones className="h-7 w-7 text-white" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-bold text-slate-900">{activeItem.title}</p>
                  <div className="mt-0.5 flex items-center gap-2">
                    {isEmpty
                      ? <span className="text-xs text-slate-500">Generate an episode to get started</span>
                      : activeItem.status === 'ready'
                        ? <>
                            <Badge variant="success" className="text-[10px]">Ready</Badge>
                            <span className="text-xs text-slate-500">{fmt(activeItem.duration)} · {totalSegs} exchanges</span>
                          </>
                        : <Badge variant="error" className="text-[10px]">Failed</Badge>
                    }
                  </div>
                </div>
                {!isEmpty && activeItem.dialogue?.length ? (
                  <button
                    onClick={() => setShowTranscript(v => !v)}
                    aria-expanded={showTranscript}
                    className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-500 hover:bg-slate-50 transition-colors shrink-0"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Transcript
                    <ChevronDown className={cn('h-3 w-3 transition-transform', showTranscript && 'rotate-180')} />
                  </button>
                ) : null}
              </div>

              {/* Current speaker indicator */}
              {playing && currentSpeaker && (
                <div className="mb-3 flex items-center gap-2">
                  <span className="text-xs text-slate-500">{loadingVoice ? 'Loading voice…' : 'Now speaking:'}</span>
                  <HostBadge host={currentSpeaker} active={true} />
                </div>
              )}

              {/* Waveform */}
              <div className="mb-4 flex h-10 items-end gap-0.5">
                {BARS.map((h, i) => {
                  const filled = i < (progress / 100) * BARS.length
                  const isCurrent = playing && i === Math.floor((progress / 100) * BARS.length)
                  return (
                    <div
                      key={i}
                      className={cn(
                        'rounded-full transition-colors duration-150',
                        filled ? 'bg-emerald-500' : 'bg-slate-200',
                        isCurrent && 'animate-pulse',
                      )}
                      style={{ width: 3, height: h }}
                    />
                  )
                })}
              </div>

              {/* Progress */}
              <div className="mb-5">
                <div className="mb-1 flex justify-between text-[10px] text-slate-500">
                  <span>Exchange {Math.min(segIndex + 1, totalSegs)} of {totalSegs || '--'}</span>
                  <span>{fmt(activeItem.duration)}</span>
                </div>
                <div className="relative h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-green-500 transition-all duration-300"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>

              {/* Controls */}
              <div className="flex items-center justify-center gap-5">
                <button
                  onClick={skipBack}
                  disabled={isEmpty || activeItem.status !== 'ready'}
                  className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 transition-all"
                  title="Back 2 exchanges"
                  aria-label="Back 2 exchanges"
                >
                  <SkipBack className="h-5 w-5" />
                </button>
                <Button
                  onClick={togglePlay}
                  disabled={isEmpty || activeItem.status !== 'ready'}
                  className="h-14 w-14 rounded-full bg-gradient-to-br from-emerald-500 to-green-500 text-white shadow-lg hover:from-emerald-600 hover:to-green-600 disabled:opacity-40"
                  size="icon"
                  aria-label={playing ? 'Pause' : 'Play'}
                >
                  {playing && loadingVoice
                    ? <Loader2 className="h-6 w-6 animate-spin" />
                    : playing
                      ? <Pause className="h-6 w-6" />
                      : <Play className="h-6 w-6 ml-0.5" />
                  }
                </Button>
                <button
                  onClick={skipForward}
                  disabled={isEmpty || activeItem.status !== 'ready'}
                  className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 transition-all"
                  title="Forward 2 exchanges"
                  aria-label="Forward 2 exchanges"
                >
                  <SkipForward className="h-5 w-5" />
                </button>
              </div>

              {playError && (
                <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-rose-100 bg-rose-50 px-3 py-2">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                  <p className="min-w-0 flex-1 text-xs text-rose-600">{playError}</p>
                  {engine === 'ai' && (
                    <button
                      type="button"
                      onClick={() => changeVoices(() => setEngine('browser'))}
                      className="text-xs font-semibold text-rose-700 underline underline-offset-2"
                    >
                      Use browser voices
                    </button>
                  )}
                </div>
              )}

              {/* Volume */}
              <div className="mt-5 flex items-center gap-3">
                <Volume2 className="h-4 w-4 text-slate-500 shrink-0" />
                <input
                  type="range" min={0} max={100} value={volume}
                  onChange={e => changeVolume(Number(e.target.value))}
                  aria-label="Volume"
                  className="flex-1 accent-emerald-600 cursor-pointer"
                />
                <span className="w-8 text-right text-xs text-slate-500">{volume}%</span>
              </div>

              {/* Voices */}
              <div className="mt-5 border-t border-slate-100 pt-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-700">Voices</p>
                  <div className="flex rounded-lg bg-slate-100 p-0.5" role="group" aria-label="Kind of voice">
                    {VOICE_ENGINES.map(option => (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={engine === option}
                        disabled={option === 'ai' && !aiAvailable}
                        onClick={() => { if (engine !== option) changeVoices(() => setEngine(option)) }}
                        className={cn(
                          'rounded-md px-2.5 py-1 text-[11px] font-medium transition-all disabled:cursor-not-allowed disabled:opacity-50',
                          engine === option ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500 hover:text-slate-700',
                        )}
                      >
                        {option === 'ai' ? 'AI voices' : 'Browser voices'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {(['HOST_1', 'HOST_2'] as const).map(host => {
                    const label = host === 'HOST_1' ? 'Alex' : 'Jordan'
                    return (
                      <label key={host} className="block min-w-0">
                        <span className="mb-1 block text-[11px] text-slate-500">{label}&apos;s voice</span>
                        {engine === 'ai' ? (
                          <select
                            className={selectClass}
                            value={host === 'HOST_1' ? aiHost1 : aiHost2}
                            onChange={e => {
                              const value = e.target.value as AiVoiceId
                              changeVoices(() => (host === 'HOST_1' ? setAiHost1 : setAiHost2)(value))
                            }}
                          >
                            {AI_VOICES.map(voice => (
                              <option key={voice.id} value={voice.id}>{voice.name} ({voice.kind.toLowerCase()})</option>
                            ))}
                          </select>
                        ) : (
                          <select
                            className={selectClass}
                            value={host === 'HOST_1' ? browserHost1 : browserHost2}
                            disabled={browserChoices.length === 0}
                            onChange={e => {
                              const value = e.target.value
                              changeVoices(() => (host === 'HOST_1' ? setBrowserHost1 : setBrowserHost2)(value))
                            }}
                          >
                            {browserChoices.length === 0 && <option value="">No voices found</option>}
                            {browserChoices.map(voice => (
                              <option key={voice.name} value={voice.name}>{voice.name.replace(/\s*-\s*English.*$/i, '')}</option>
                            ))}
                          </select>
                        )}
                      </label>
                    )
                  })}
                </div>
                <p className="mt-2 text-[10px] text-slate-500">
                  {engine === 'ai'
                    ? 'Natural AI voices. Each episode loads as it plays.'
                    : aiAvailable
                      ? 'Voices built into your browser and device. Free and quick, but less natural.'
                      : 'Voices built into your browser and device. Sign in to use natural AI voices.'}
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Transcript */}
          <AnimatePresence>
            {showTranscript && dialogue.length > 0 && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden"
              >
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                      <FileText className="h-4 w-4 text-emerald-500" />
                      Episode Transcript
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="px-5 pb-5">
                    <div ref={transcriptRef} className="max-h-72 overflow-y-auto space-y-3 pr-1">
                      {dialogue.map((line, i) => (
                        <div
                          key={i}
                          data-seg={i}
                          className={cn(
                            'flex gap-2.5 rounded-xl p-3 transition-colors',
                            i === segIndex && playing ? 'bg-emerald-50 border border-emerald-100' : 'hover:bg-slate-50',
                          )}
                        >
                          <HostBadge host={line.speaker} active={i === segIndex && playing} />
                          <p className="text-xs leading-relaxed text-slate-700 flex-1">{line.text}</p>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        {/* ── Sidebar ────────────────────────────────────────────────────── */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} className="min-w-0 space-y-4">

          {/* Episode queue */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Music className="h-4 w-4 text-emerald-500" />
                Episodes
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4 space-y-2">
              {audioItems.map(item => (
                <button
                  key={item.id}
                  onClick={() => selectItem(item)}
                  className={cn(
                    'w-full flex items-center gap-3 rounded-xl border p-3 text-left transition-all',
                    activeItem.id === item.id
                      ? 'border-emerald-200 bg-emerald-50'
                      : 'border-slate-100 bg-white hover:bg-slate-50',
                    item.status !== 'ready' && 'opacity-50 cursor-default',
                  )}
                >
                  <div className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold',
                    item.status === 'ready' ? 'bg-emerald-100 text-emerald-600' : 'bg-slate-100 text-slate-500',
                  )}>
                    {item.status === 'generating' ? <Loader2 className="h-4 w-4 animate-spin text-amber-500" /> : 'EP'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-slate-700">{item.title}</p>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      {item.status === 'ready'
                        ? `${fmt(item.duration)} · ${item.dialogue?.length ?? 0} exchanges`
                        : item.status === 'generating' ? 'Generating...' : 'Failed'}
                    </p>
                  </div>
                  {activeItem.id === item.id && playing && (
                    <div className="flex gap-0.5 items-end">
                      {[8, 12, 8].map((h, i) => (
                        <div key={i} className="w-0.5 rounded-full bg-emerald-500 animate-bounce" style={{ height: h, animationDelay: `${i * 120}ms` }} />
                      ))}
                    </div>
                  )}
                </button>
              ))}
              {audioItems.length === 0 && (
                <p className="py-6 text-center text-xs text-slate-500">No episodes yet. Generate one below.</p>
              )}
            </CardContent>
          </Card>

          {/* Generate card */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-emerald-500" />
                Generate Episode
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              {/* Tabs */}
              <div className="mb-3 flex rounded-xl bg-slate-100 p-0.5">
                {([
                  { id: 'note', icon: FileText, label: 'Note' },
                  { id: 'pdf', icon: Upload, label: 'PDF' },
                  { id: 'paste', icon: ClipboardPaste, label: 'Paste' },
                ] as const).map(t => (
                  <button
                    key={t.id}
                    onClick={() => setStudio({ source: t.id })}
                    aria-pressed={tab === t.id}
                    className={cn(
                      'flex flex-1 items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium transition-all',
                      tab === t.id ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500 hover:text-slate-700',
                    )}
                  >
                    <t.icon className="h-3 w-3" />
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Tab content */}
              <div className="mb-3">
                {tab === 'note' && (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                    {notes.length === 0 && (
                      <p className="rounded-lg bg-slate-50 p-3 text-center text-xs text-slate-500">
                        Create a note first, then come back here.
                      </p>
                    )}
                    {notes.slice(0, 12).map(note => (
                      <button
                        key={note.id}
                        onClick={() => setStudio({ selectedNote: note.id === selectedNote ? null : note.id })}
                        className={cn(
                          'w-full flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-all',
                          selectedNote === note.id
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-slate-100 hover:bg-slate-50 text-slate-700',
                        )}
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                        <span className="flex-1 truncate">{note.title}</span>
                        {selectedNote === note.id && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
                      </button>
                    ))}
                  </div>
                )}

                {tab === 'pdf' && (
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.docx,.txt,.md"
                      className="hidden"
                      onChange={e => {
                        selectDocument(e.target.files?.[0] ?? null)
                        e.currentTarget.value = ''
                      }}
                    />
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      disabled={generating}
                      className={cn(
                        'w-full rounded-xl border-2 border-dashed p-5 text-center transition-all disabled:cursor-not-allowed',
                        pdfFile
                          ? 'border-emerald-300 bg-emerald-50'
                          : 'border-slate-200 hover:border-emerald-300 hover:bg-slate-50',
                      )}
                    >
                      {pdfFile ? (
                        <>
                          <Check className="mx-auto mb-1 h-5 w-5 text-emerald-500" />
                          <p className="text-xs font-medium text-emerald-700 truncate">{pdfFile.name}</p>
                          <p className="text-[10px] text-slate-500 mt-0.5">{formatFileSize(pdfFile.size)} · Click to change</p>
                        </>
                      ) : (
                        <>
                          <Upload className="mx-auto mb-1 h-5 w-5 text-slate-500" />
                          <p className="text-xs font-medium text-slate-600">Upload PDF, DOCX, or TXT</p>
                          <p className="text-[10px] text-slate-500 mt-0.5">Up to 10 MB</p>
                        </>
                      )}
                    </button>

                    {isLargeDocument && (
                      <div className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                          <Radio className="h-3.5 w-3.5" />
                          Large document detected
                        </div>
                        <p className="mt-1 text-[10px] leading-relaxed text-emerald-700">
                          Create a series to cover more sections. Each episode is saved separately; the raw file stays on this device.
                        </p>
                        <div className="mt-2 grid grid-cols-3 gap-1.5">
                          {SERIES_EPISODE_OPTIONS.map(option => (
                            <button
                              key={option}
                              type="button"
                              aria-pressed={episodeCount === option}
                              onClick={() => setStudio({ episodeCount: option })}
                              className={cn(
                                'rounded-lg border px-2 py-1.5 text-[10px] font-semibold transition-colors',
                                episodeCount === option
                                  ? 'border-emerald-500 bg-emerald-700 text-white'
                                  : 'border-emerald-200 bg-white text-emerald-700 hover:border-emerald-400',
                              )}
                            >
                              {option === 1 ? '1 episode' : `Up to ${option} parts`}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {tab === 'paste' && (
                  <div>
                    <textarea
                      value={pasteText}
                      onChange={e => setStudio({ pasteText: e.target.value })}
                      placeholder="Paste your notes, textbook excerpts, or any text here..."
                      aria-label="Text for the podcast"
                      className="w-full h-28 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 placeholder:text-slate-400 resize-none focus:border-emerald-300 focus:outline-none focus:bg-white transition-all"
                    />
                    <p className="mt-1 text-right text-[10px] text-slate-500">{pasteText.length} chars</p>
                  </div>
                )}
              </div>

              {/* Errors / success */}
              {studio.error && (
                <div className="mb-2 flex items-start gap-2 rounded-lg border border-rose-100 bg-rose-50 px-3 py-2">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                  <p className="text-xs text-rose-600">{studio.error}</p>
                </div>
              )}
              {studio.success && (
                <div className="mb-2 flex items-center gap-2 rounded-lg border border-emerald-100 bg-emerald-50 px-3 py-2">
                  <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  <p className="text-xs text-emerald-700 font-medium">{studio.success}</p>
                </div>
              )}

              {generating ? (
                <div className="space-y-2" role="status">
                  <div className="flex items-center justify-between text-[10px] text-slate-500">
                    <span>
                      {studio.total > 1 ? `Episode ${studio.part} of ${studio.total} · ` : ''}
                      {GEN_STEPS[genStep]}
                    </span>
                    <span>{Math.round(genProgress)}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-green-400 transition-all duration-300"
                      style={{ width: `${genProgress}%` }}
                    />
                  </div>
                  <p className="text-center text-[10px] text-slate-500">
                    Usually takes 20–35 seconds per episode. You can open other pages; we&apos;ll tell you when it&apos;s ready.
                  </p>
                </div>
              ) : (
                <Button
                  className="w-full gap-1.5 text-xs"
                  onClick={generate}
                  disabled={!canGenerate}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {isLargeDocument && episodeCount > 1 ? `Generate Up to ${episodeCount} Episodes` : 'Generate Podcast Episode'}
                </Button>
              )}

              {!generating && (
                <p className="mt-2 text-center text-[10px] text-slate-500">
                  AI-powered · Free · ~30 sec to generate
                </p>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </div>
  )
}
