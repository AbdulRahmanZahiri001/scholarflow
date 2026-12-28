import { differenceInCalendarDays } from 'date-fns'
import type { Task } from './types'

export interface PlannedTask {
  task: Task
  minutes: number
  reason: string
}

const PRIORITY_POINTS: Record<Task['priority'], number> = { urgent: 30, high: 20, medium: 10, low: 0 }
const DEFAULT_MINUTES = 60
// A long project gets a focused block today, not its whole estimate
const MAX_BLOCK_MINUTES = 120

function reasonFor(task: Task, days: number | null): string {
  if (days !== null && days < 0) return 'Overdue'
  if (days === 0) return 'Due today'
  if (days === 1) return 'Due tomorrow'
  if (days !== null && days <= 6) return `Due in ${days} days`
  if (task.priority === 'urgent' || task.priority === 'high') return 'High priority'
  return 'Get ahead'
}

/**
 * Picks what to work on today: overdue work first, then the soonest and most
 * important, until about `budgetMinutes` of work is planned. Always returns at
 * least one task when any is open.
 */
export function planToday(tasks: Task[], now = new Date(), budgetMinutes = 180, maxItems = 4): PlannedTask[] {
  const open = tasks.filter((task) => task.status !== 'completed')
  const scored = open.map((task) => {
    const days = task.dueDate ? differenceInCalendarDays(task.dueDate, now) : null
    // Sooner is more pressing; overdue is most pressing of all
    const urgency = days === null ? 0 : days < 0 ? 100 : Math.max(0, 60 - days * 8)
    const examBoost = task.type === 'exam' || task.type === 'quiz' ? 5 : 0
    const startedBoost = task.status === 'in_progress' ? 5 : 0
    return { task, days, score: urgency + PRIORITY_POINTS[task.priority] + examBoost + startedBoost }
  })
  scored.sort((a, b) => b.score - a.score || (a.task.dueDate?.getTime() ?? Infinity) - (b.task.dueDate?.getTime() ?? Infinity))

  const plan: PlannedTask[] = []
  let used = 0
  for (const { task, days } of scored) {
    if (plan.length >= maxItems) break
    const minutes = Math.min(MAX_BLOCK_MINUTES, Math.round((task.estimatedHours ?? DEFAULT_MINUTES / 60) * 60))
    if (plan.length > 0 && used + minutes > budgetMinutes) continue
    plan.push({ task, minutes, reason: reasonFor(task, days) })
    used += minutes
  }
  return plan
}
