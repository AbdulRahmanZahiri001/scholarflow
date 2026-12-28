'use client'

import { useCallback, useSyncExternalStore } from 'react'

/**
 * Settings that belong to this device rather than the account: theme, text size,
 * motion, the weekly study goal and dismissed hints. They live in localStorage and
 * every component that reads one updates when it changes, in this tab or another.
 */

const PREFERENCE_EVENT = 'scholarflow-preference-change'

export type ThemeMode = 'light' | 'dark' | 'system'
export type TextSize = 'normal' | 'large' | 'larger'

export const PREFERENCE_KEYS = {
  theme: 'sf-theme',
  textSize: 'sf-text-size',
  reduceMotion: 'sf-reduce-motion',
  weeklyGoalMinutes: 'sf-weekly-goal-minutes',
  checklistDismissed: 'sf-checklist-dismissed',
  podcastVoices: 'sf-podcast-voices',
  podcastHost1: 'sf-podcast-host-1',
  podcastHost2: 'sf-podcast-host-2',
  podcastBrowserHost1: 'sf-podcast-browser-host-1',
  podcastBrowserHost2: 'sf-podcast-browser-host-2',
} as const

function read(key: string): string | null {
  if (typeof window === 'undefined') return null
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writePreference(key: string, value: string | number | boolean | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, String(value))
  } catch {
    // Private browsing can refuse storage; the setting then lasts for this page only
  }
  window.dispatchEvent(new Event(PREFERENCE_EVENT))
}

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange)
  window.addEventListener(PREFERENCE_EVENT, onChange)
  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener(PREFERENCE_EVENT, onChange)
  }
}

/** A string preference limited to the given choices. */
export function useChoicePreference<T extends string>(key: string, choices: readonly T[], fallback: T): [T, (value: T) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => {
      const stored = read(key)
      return stored !== null && (choices as readonly string[]).includes(stored) ? stored as T : fallback
    },
    () => fallback,
  )
  const set = useCallback((next: T) => writePreference(key, next), [key])
  return [value, set]
}

export function useNumberPreference(key: string, fallback: number, min: number, max: number): [number, (value: number) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => {
      const stored = Number(read(key))
      return read(key) !== null && Number.isFinite(stored) ? Math.min(max, Math.max(min, stored)) : fallback
    },
    () => fallback,
  )
  const set = useCallback((next: number) => writePreference(key, Math.min(max, Math.max(min, Math.round(next)))), [key, max, min])
  return [value, set]
}

export function useBooleanPreference(key: string, fallback = false): [boolean, (value: boolean) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => {
      const stored = read(key)
      return stored === null ? fallback : stored === 'true'
    },
    () => fallback,
  )
  const set = useCallback((next: boolean) => writePreference(key, next), [key])
  return [value, set]
}

// ─── Appearance ──────────────────────────────────────────────────────────────

const THEMES = ['light', 'dark', 'system'] as const
const TEXT_SIZES = ['normal', 'large', 'larger'] as const

export function applyTheme(theme: ThemeMode) {
  if (typeof document === 'undefined') return
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  const dark = theme === 'dark' || (theme === 'system' && prefersDark)
  document.documentElement.classList.toggle('dark', dark)
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
  document.documentElement.setAttribute('data-theme', theme)
}

export function setTheme(theme: ThemeMode) {
  writePreference(PREFERENCE_KEYS.theme, theme)
  applyTheme(theme)
}

export function useTheme(): [ThemeMode, (theme: ThemeMode) => void] {
  const [theme] = useChoicePreference(PREFERENCE_KEYS.theme, THEMES, 'system')
  return [theme, setTheme]
}

/** The theme actually on screen, with "system" resolved. */
export function isDarkNow(): boolean {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
}

export function useTextSize(): [TextSize, (size: TextSize) => void] {
  const [size, setStored] = useChoicePreference(PREFERENCE_KEYS.textSize, TEXT_SIZES, 'normal')
  const set = useCallback((next: TextSize) => {
    setStored(next)
    document.documentElement.setAttribute('data-text-size', next)
  }, [setStored])
  return [size, set]
}

export function useReduceMotion(): [boolean, (value: boolean) => void] {
  const [reduce, setStored] = useBooleanPreference(PREFERENCE_KEYS.reduceMotion)
  const set = useCallback((next: boolean) => {
    setStored(next)
    document.documentElement.toggleAttribute('data-reduce-motion', next)
  }, [setStored])
  return [reduce, set]
}

/** Weekly focus goal in minutes; 0 means no goal. */
export function useWeeklyGoal(): [number, (minutes: number) => void] {
  return useNumberPreference(PREFERENCE_KEYS.weeklyGoalMinutes, 600, 0, 60 * 80)
}
