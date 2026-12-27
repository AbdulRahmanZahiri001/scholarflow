import type { StudySession, Task } from './types'

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

/** Days in a row with a finished task or a focus session, up to today or yesterday. */
export function calculateStreak(tasks: Task[], sessions: StudySession[] = []): number {
  const activeDays = new Set(sessions.map((session) => dayKey(session.startedAt)))
  for (const task of tasks) {
    if (task.status === 'completed' && task.completedAt) activeDays.add(dayKey(new Date(task.completedAt)))
  }

  const day = new Date()
  if (!activeDays.has(dayKey(day))) day.setDate(day.getDate() - 1)

  let streak = 0
  while (activeDays.has(dayKey(day))) {
    streak++
    day.setDate(day.getDate() - 1)
  }
  return streak
}

export function streakMessage(streak: number): string {
  if (streak === 0) return 'Finish a task or a focus session to start!'
  if (streak === 1) return '1 day streak — keep it going!'
  if (streak < 7) return `${streak} day streak — you're building momentum!`
  if (streak < 14) return `${streak} days strong — impressive!`
  if (streak < 30) return `${streak} day streak — you're on fire!`
  return `${streak} day streak — absolute legend!`
}
