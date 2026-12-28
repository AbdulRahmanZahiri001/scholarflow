import { startOfWeek } from 'date-fns'

export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  return minutes % 60 === 0 ? `${minutes / 60} h` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

/** Minutes studied since Monday, for the weekly goal */
export function minutesThisWeek(sessions: { startedAt: Date; minutes: number }[], now = new Date()): number {
  const monday = startOfWeek(now, { weekStartsOn: 1 })
  return sessions.filter((session) => session.startedAt >= monday).reduce((sum, session) => sum + session.minutes, 0)
}
