import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { format, isToday, isTomorrow, differenceInDays, differenceInCalendarDays, isPast } from 'date-fns'
import type { Task } from './types'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDate(date: Date, formatStr: string = 'MMM d, yyyy'): string {
  return format(date, formatStr)
}

export function formatRelativeDate(date: Date): string {
  if (isToday(date)) return 'Today'
  if (isTomorrow(date)) return 'Tomorrow'
  // Calendar days, so a date two days away never reads "In 1 days"
  const diff = differenceInCalendarDays(date, new Date())
  if (diff === -1) return 'Yesterday'
  if (diff < 0) return `${Math.abs(diff)} days ago`
  if (diff < 7) return `In ${diff} days`
  return format(date, 'MMM d')
}

/**
 * Reads a syllabus date as the student's local calendar day. `new Date('2027-04-10')`
 * is midnight UTC, which is still April 9 in the Americas. Dates without a time
 * are due at the end of the day.
 */
export function parseLocalDate(value: string): Date {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/)
  if (!match) return new Date(value)
  const [year, month, day, hour, minute] = match.slice(1).map((part) => Number(part ?? 0))
  const hasTime = hour > 0 || minute > 0
  return new Date(year, month - 1, day, hasTime ? hour : 23, hasTime ? minute : 59)
}

export function getDueDateStatus(date: Date): 'overdue' | 'urgent' | 'soon' | 'upcoming' {
  if (isPast(date)) return 'overdue'
  const diff = differenceInDays(date, new Date())
  if (diff === 0) return 'urgent'
  if (diff <= 3) return 'soon'
  return 'upcoming'
}

export function getEffectiveTaskStatus(task: Pick<Task, 'status' | 'dueDate'>): Task['status'] {
  if (task.status === 'completed') return 'completed'
  if (task.dueDate && getDueDateStatus(new Date(task.dueDate)) === 'overdue') return 'overdue'
  return task.status === 'overdue' ? 'not_started' : task.status
}

/** The one letter scale used everywhere in ScholarFlow */
export function percentToLetter(pct: number): string {
  if (pct >= 90) return 'A+'
  if (pct >= 85) return 'A'
  if (pct >= 80) return 'A-'
  if (pct >= 75) return 'B+'
  if (pct >= 70) return 'B'
  if (pct >= 65) return 'B-'
  if (pct >= 60) return 'C+'
  if (pct >= 55) return 'C'
  if (pct >= 50) return 'D'
  return 'F'
}

/** Grade points on the same scale as percentToLetter */
export function percentToGPA(pct: number): number {
  if (pct >= 90) return 4.0
  if (pct >= 85) return 3.7
  if (pct >= 80) return 3.3
  if (pct >= 75) return 3.0
  if (pct >= 70) return 2.7
  if (pct >= 65) return 2.3
  if (pct >= 60) return 2.0
  if (pct >= 55) return 1.7
  if (pct >= 50) return 1.0
  return 0.0
}

export function getLetterGrade(percentage: number): string {
  return percentToLetter(percentage)
}

export function getGradeColor(percentage: number): string {
  if (percentage >= 85) return 'text-emerald-600'
  if (percentage >= 70) return 'text-blue-600'
  if (percentage >= 60) return 'text-amber-600'
  return 'text-rose-600'
}

export function getGradeRingColor(percentage: number): string {
  if (percentage >= 85) return 'text-emerald-500'
  if (percentage >= 70) return 'text-blue-500'
  if (percentage >= 60) return 'text-amber-500'
  return 'text-rose-500'
}

export function getPriorityColor(priority: string): string {
  switch (priority) {
    case 'urgent': return 'bg-rose-100 text-rose-700 border-rose-200'
    case 'high': return 'bg-orange-100 text-orange-700 border-orange-200'
    case 'medium': return 'bg-amber-100 text-amber-700 border-amber-200'
    case 'low': return 'bg-slate-100 text-slate-600 border-slate-200'
    default: return 'bg-slate-100 text-slate-600 border-slate-200'
  }
}

export function getStatusColor(status: string): string {
  switch (status) {
    case 'completed': return 'bg-emerald-100 text-emerald-700 border-emerald-200'
    case 'in_progress': return 'bg-blue-100 text-blue-700 border-blue-200'
    case 'overdue': return 'bg-rose-100 text-rose-700 border-rose-200'
    case 'not_started': return 'bg-slate-100 text-slate-600 border-slate-200'
    default: return 'bg-slate-100 text-slate-600 border-slate-200'
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** A course color that stays readable as text on light and dark pages. */
export function courseTextColor(color?: string): string {
  return `color-mix(in srgb, ${color ?? '#059669'} 65%, var(--course-ink))`
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

export function truncate(str: string, length: number): string {
  if (str.length <= length) return str
  return `${str.slice(0, length)}...`
}
