'use client'

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useAuth } from './auth-context'
import { createStudySession, loadStudySessions } from './supabase-data'
import type { StudySession } from './types'

const HISTORY_DAYS = 90

export interface FocusTimer {
  /** Also the id of the saved session, so it can never be counted twice */
  id: string
  kind: 'focus' | 'break'
  minutes: number
  courseId?: string
  startedAt: number
  /** Set while running */
  endsAt?: number
  /** Milliseconds left while paused */
  remaining?: number
}

interface FocusStore {
  timer: FocusTimer | null
  /** Seconds left, or 0 without a timer */
  secondsLeft: number
  sessions: StudySession[]
  start: (minutes: number, courseId?: string, kind?: FocusTimer['kind']) => void
  pause: () => void
  resume: () => void
  /** Ends the timer and saves the minutes studied so far */
  finish: () => void
  cancel: () => void
}

const FocusContext = createContext<FocusStore | null>(null)

function readTimer(key: string): FocusTimer | null {
  try {
    const timer = JSON.parse(localStorage.getItem(key) ?? 'null') as FocusTimer | null
    return timer && typeof timer.id === 'string' && typeof timer.minutes === 'number' ? timer : null
  } catch {
    return null
  }
}

function writeTimer(key: string, timer: FocusTimer | null) {
  try {
    if (timer) localStorage.setItem(key, JSON.stringify(timer))
    else localStorage.removeItem(key)
  } catch {
    // Private mode: the timer still works until the page is closed
  }
}

function msLeft(timer: FocusTimer, now: number): number {
  return Math.max(0, timer.endsAt !== undefined ? timer.endsAt - now : timer.remaining ?? 0)
}

function chime() {
  try {
    const audio = new AudioContext()
    for (const [index, frequency] of [660, 880].entries()) {
      const tone = audio.createOscillator()
      const volume = audio.createGain()
      const at = audio.currentTime + index * 0.25
      tone.frequency.value = frequency
      volume.gain.setValueAtTime(0.15, at)
      volume.gain.exponentialRampToValueAtTime(0.001, at + 0.5)
      tone.connect(volume).connect(audio.destination)
      tone.start(at)
      tone.stop(at + 0.5)
    }
    window.setTimeout(() => { void audio.close() }, 1500)
  } catch {
    // Sound is optional
  }
}

export function FocusProvider({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  const userId = user?.id
  const storageKey = `sf-focus-${userId ?? 'demo'}`
  const [timer, setTimer] = useState<FocusTimer | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [sessions, setSessions] = useState<StudySession[]>([])
  const endedRef = useRef<string | null>(null)

  // Each account has its own timer and history on a shared computer
  useEffect(() => {
    if (loading) return
    let cancelled = false
    function loadHistory() {
      if (!userId) return
      loadStudySessions(new Date(Date.now() - HISTORY_DAYS * 86_400_000))
        .then((saved) => {
          if (!cancelled) setSessions((current) => [...current.filter((item) => !saved.some((other) => other.id === item.id)), ...saved])
        })
        .catch((error) => console.error(error))
    }
    const first = window.setTimeout(() => {
      setTimer(readTimer(storageKey))
      setNow(Date.now())
      setSessions([])
      loadHistory()
    }, 0)
    // Pausing or stopping in one tab applies to the others
    let reload = 0
    function sync(event: StorageEvent) {
      if (event.key !== storageKey) return
      const next = readTimer(storageKey)
      setTimer(next)
      setNow(Date.now())
      // The other tab is saving the finished session right now
      if (!next) reload = window.setTimeout(loadHistory, 1500)
    }
    window.addEventListener('storage', sync)
    return () => {
      cancelled = true
      window.clearTimeout(first)
      window.clearTimeout(reload)
      window.removeEventListener('storage', sync)
    }
  }, [loading, storageKey, userId])

  const change = useCallback((next: FocusTimer | null) => {
    setTimer(next)
    setNow(Date.now())
    writeTimer(storageKey, next)
  }, [storageKey])

  const record = useCallback((ended: FocusTimer, minutes: number) => {
    if (ended.kind !== 'focus' || minutes < 1) return
    const session: StudySession = {
      id: ended.id,
      courseId: ended.courseId,
      minutes,
      startedAt: new Date(ended.startedAt),
    }
    setSessions((current) => current.some((item) => item.id === session.id) ? current : [session, ...current])
    if (userId) {
      createStudySession(session, userId).catch((error) => {
        toast.error(error instanceof Error ? error.message : 'Could not save your study time')
      })
    }
  }, [userId])

  // The end time is stored, so the timer stays right in sleeping tabs and after a refresh
  const running = timer?.endsAt !== undefined
  useEffect(() => {
    if (!timer || !running) return
    function tick() {
      if (!timer) return
      const time = Date.now()
      setNow(time)
      if (msLeft(timer, time) > 0 || endedRef.current === timer.id) return
      endedRef.current = timer.id
      change(null)
      record(timer, timer.minutes)
      chime()
      const message = timer.kind === 'focus' ? `Focus done: ${timer.minutes} minutes. Take a break!` : 'Break is over. Ready to focus?'
      toast.success(message)
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) {
        try { new Notification('ScholarFlow', { body: message, icon: '/icon-512.png' }) } catch { /* Not supported on some phones */ }
      }
    }
    const first = window.setTimeout(tick, 0)
    const interval = window.setInterval(tick, 1000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [change, record, running, timer])

  const secondsLeft = timer ? Math.ceil(msLeft(timer, now) / 1000) : 0

  // The tab title shows the countdown, so the timer is visible from other tabs
  const baseTitle = useRef<string | null>(null)
  useEffect(() => {
    if (!timer) {
      if (baseTitle.current !== null) {
        document.title = baseTitle.current
        baseTitle.current = null
      }
      return
    }
    if (baseTitle.current === null) baseTitle.current = document.title
    const label = timer.kind === 'focus' ? 'Focus' : 'Break'
    document.title = running ? `${formatClock(secondsLeft)} · ${label}` : `Paused · ${label}`
  }, [running, secondsLeft, timer])

  const value = useMemo<FocusStore>(() => ({
    timer,
    secondsLeft,
    sessions,
    start: (minutes, courseId, kind = 'focus') => {
      const time = Date.now()
      change({ id: crypto.randomUUID(), kind, minutes, courseId, startedAt: time, endsAt: time + minutes * 60_000 })
    },
    pause: () => {
      if (timer?.endsAt === undefined) return
      change({ ...timer, endsAt: undefined, remaining: msLeft(timer, Date.now()) })
    },
    resume: () => {
      if (!timer || timer.endsAt !== undefined) return
      change({ ...timer, endsAt: Date.now() + (timer.remaining ?? 0), remaining: undefined })
    },
    finish: () => {
      if (!timer) return
      const studied = Math.round((timer.minutes * 60_000 - msLeft(timer, Date.now())) / 60_000)
      change(null)
      record(timer, Math.min(timer.minutes, studied))
    },
    cancel: () => change(null),
  }), [change, record, secondsLeft, sessions, timer])

  return <FocusContext.Provider value={value}>{children}</FocusContext.Provider>
}

export function useFocus(): FocusStore {
  const context = useContext(FocusContext)
  if (!context) throw new Error('useFocus must be used inside FocusProvider')
  return context
}

export function formatClock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
