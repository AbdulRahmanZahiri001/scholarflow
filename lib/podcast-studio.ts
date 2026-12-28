'use client'

import { useSyncExternalStore } from 'react'

// The Podcast page's choices and its running generation live here, outside the
// page, so they survive a visit to another page. A full reload still clears them.

export const SERIES_EPISODE_OPTIONS = [1, 3, 5] as const
export type SeriesEpisodeCount = (typeof SERIES_EPISODE_OPTIONS)[number]
export type PodcastSource = 'note' | 'pdf' | 'paste'

export interface PodcastStudioState {
  /** Whose choices these are: a user id, or 'demo'. Another account starts fresh. */
  owner: string
  activeId: string
  source: PodcastSource
  selectedNote: string | null
  document: File | null
  pasteText: string
  episodeCount: SeriesEpisodeCount
  generating: boolean
  part: number
  total: number
  /** When the current part started, in milliseconds, for the progress bar. */
  partStartedAt: number
  error: string | null
  success: string | null
}

const INITIAL: PodcastStudioState = {
  owner: '',
  activeId: '',
  source: 'note',
  selectedNote: null,
  document: null,
  pasteText: '',
  episodeCount: 1,
  generating: false,
  part: 1,
  total: 1,
  partStartedAt: 0,
  error: null,
  success: null,
}

let state = INITIAL
let openPages = 0
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function getSnapshot() {
  return state
}

function getServerSnapshot() {
  return INITIAL
}

export function usePodcastStudio(owner: string): PodcastStudioState {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  return snapshot.owner === owner ? snapshot : { ...INITIAL, owner }
}

export function getPodcastStudio(owner: string): PodcastStudioState {
  return state.owner === owner ? state : { ...INITIAL, owner }
}

/**
 * Changes the studio for one account. A change for a different account starts
 * from a clean slate, unless another account's generation is still running, in
 * which case the change is dropped so the two never mix.
 */
export function updatePodcastStudio(owner: string, patch: Partial<Omit<PodcastStudioState, 'owner'>>) {
  if (state.owner !== owner) {
    if (state.generating) return
    state = { ...INITIAL, owner }
  }
  state = { ...state, ...patch }
  listeners.forEach(listener => listener())
}

/** Call from the page's effect; the returned function marks it closed again. */
export function trackPodcastPage(): () => void {
  openPages += 1
  return () => { openPages -= 1 }
}

export function isPodcastPageOpen(): boolean {
  return openPages > 0
}
