import type { Course, Task } from './types'

/**
 * Turns one line such as "Lab report MATH 2050 due fri 5pm !high 2h" into a task.
 * Everything is optional except the title; words that were understood are removed
 * from the title and listed in `understood` so the form can show them.
 */
export interface QuickAddResult {
  title: string
  courseId?: string
  type: Task['type']
  priority: Task['priority']
  dueDate?: Date
  estimatedHours?: number
  understood: string[]
}

type CourseRef = Pick<Course, 'id' | 'code'>

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

const TYPE_WORDS: Array<[RegExp, Task['type']]> = [
  [/\bproject\b/i, 'project'],
  [/\b(exam|midterm|finals)\b/i, 'exam'],
  [/\bquiz(zes)?\b/i, 'quiz'],
  [/\blab\b/i, 'lab'],
  [/\b(read|reading|chapter)\b/i, 'reading'],
  [/\b(assignment|essay|paper|problem set|homework|hw|report)\b/i, 'assignment'],
]

const PRIORITY_WORDS: Record<string, Task['priority']> = {
  urgent: 'urgent', high: 'high', medium: 'medium', med: 'medium', low: 'low',
}

function weekdayIndex(word: string): number {
  const lower = word.toLowerCase()
  return WEEKDAYS.findIndex((day) => day.startsWith(lower) && lower.length >= 3)
}

function monthIndex(word: string): number {
  const lower = word.toLowerCase().replace(/\.$/, '')
  return MONTHS.findIndex((month) => month.startsWith(lower) && lower.length >= 3)
}

function startOfDay(date: Date): Date {
  const copy = new Date(date)
  copy.setHours(0, 0, 0, 0)
  return copy
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date)
  copy.setDate(copy.getDate() + days)
  return copy
}

/** Removes the first match from the text and returns what was removed. */
function take(text: { value: string }, pattern: RegExp): RegExpMatchArray | null {
  const match = text.value.match(pattern)
  if (!match || match.index === undefined) return null
  text.value = `${text.value.slice(0, match.index)} ${text.value.slice(match.index + match[0].length)}`
  return match
}

function parseTime(text: { value: string }): { hours: number; minutes: number; label: string } | null {
  const named = take(text, /\b(?:at\s+)?(noon|midnight|tonight)\b/i)
  if (named) {
    const word = named[1].toLowerCase()
    if (word === 'noon') return { hours: 12, minutes: 0, label: 'noon' }
    if (word === 'tonight') return { hours: 21, minutes: 0, label: 'tonight' }
    return { hours: 23, minutes: 59, label: 'midnight' }
  }

  const twelveHour = take(text, /\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i)
  if (twelveHour) {
    let hours = Number(twelveHour[1])
    const minutes = Number(twelveHour[2] ?? 0)
    if (hours < 1 || hours > 12 || minutes > 59) return null
    const pm = twelveHour[3].toLowerCase() === 'pm'
    if (hours === 12) hours = pm ? 12 : 0
    else if (pm) hours += 12
    return { hours, minutes, label: twelveHour[0].replace(/^at\s+/i, '').trim() }
  }

  const twentyFour = take(text, /\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/)
  if (twentyFour) {
    return { hours: Number(twentyFour[1]), minutes: Number(twentyFour[2]), label: `${twentyFour[1]}:${twentyFour[2]}` }
  }
  return null
}

function parseDay(text: { value: string }, now: Date): { date: Date; label: string } | null {
  const today = startOfDay(now)

  const relativeWord = take(text, /\b(today|tonight|tomorrow|tmrw?|tmr)\b/i)
  if (relativeWord) {
    const word = relativeWord[1].toLowerCase()
    if (word === 'today') return { date: today, label: 'today' }
    if (word === 'tonight') {
      // "tonight" is also a time, so put it back for parseTime
      text.value = `${text.value} tonight`
      return { date: today, label: 'today' }
    }
    return { date: addDays(today, 1), label: 'tomorrow' }
  }

  const inDays = take(text, /\bin\s+(\d{1,3})\s+(day|days|week|weeks)\b/i)
  if (inDays) {
    const amount = Number(inDays[1]) * (inDays[2].toLowerCase().startsWith('week') ? 7 : 1)
    return { date: addDays(today, amount), label: inDays[0].trim() }
  }

  const nextWeek = take(text, /\bnext\s+week\b/i)
  if (nextWeek) return { date: addDays(today, 7), label: 'next week' }

  const iso = take(text, /\b(\d{4})-(\d{2})-(\d{2})\b/)
  if (iso) {
    const date = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))
    if (!Number.isNaN(date.getTime()) && date.getMonth() === Number(iso[2]) - 1) return { date, label: iso[0] }
  }

  // "jan 15", "january 15th", "15 jan"
  const candidates = [
    ...[...text.value.matchAll(/\b([a-z]{3,9}\.?)\s+(\d{1,2})(?:st|nd|rd|th)?\b/gi)].map((m) => ({ match: m[0], monthWord: m[1], dayWord: m[2] })),
    ...[...text.value.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9}\.?)(?![a-z])/gi)].map((m) => ({ match: m[0], monthWord: m[2], dayWord: m[1] })),
  ]
  for (const { match, monthWord, dayWord } of candidates) {
    const month = monthIndex(monthWord)
    const day = Number(dayWord)
    if (month === -1 || day < 1 || day > 31) continue
    let date = new Date(today.getFullYear(), month, day)
    if (date.getMonth() !== month) continue
    // A date that already passed this year means next year
    if (date < today) date = new Date(today.getFullYear() + 1, month, day)
    take(text, new RegExp(match.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'))
    return { date, label: match.trim() }
  }

  const weekday = text.value.match(/\b(next\s+|this\s+)?([a-z]{3,9})\b/gi)
  for (const candidate of weekday ?? []) {
    const parts = candidate.trim().split(/\s+/)
    const index = weekdayIndex(parts[parts.length - 1])
    if (index === -1) continue
    const forceNext = parts[0].toLowerCase() === 'next'
    let offset = (index - today.getDay() + 7) % 7
    if (offset === 0) offset = 7 // "friday" said on a Friday means next Friday
    if (forceNext && offset < 7) offset += 7
    take(text, new RegExp(`\\b${candidate.replace(/\s+/g, '\\s+')}\\b`, 'i'))
    return { date: addDays(today, offset), label: candidate.trim() }
  }

  return null
}

export function parseQuickAdd(input: string, courses: CourseRef[], now: Date = new Date()): QuickAddResult {
  const text = { value: ` ${input.trim()} ` }
  const understood: string[] = []

  // Course codes, with or without the space: "MATH 2050", "math2050"
  let courseId: string | undefined
  const byLength = [...courses].sort((a, b) => b.code.length - a.code.length)
  for (const course of byLength) {
    const compact = course.code.replace(/\s+/g, '')
    if (!compact) continue
    const letters = compact.match(/^[a-z]+/i)?.[0] ?? ''
    const rest = compact.slice(letters.length).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const pattern = letters
      ? new RegExp(`\\b${letters}\\s*${rest}\\b`, 'i')
      : new RegExp(`\\b${compact.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
    if (take(text, pattern)) {
      courseId = course.id
      understood.push(course.code)
      break
    }
  }

  // Priority: "!high", "!!", "!!!"
  let priority: Task['priority'] = 'medium'
  const bang = take(text, /(^|\s)!(urgent|high|medium|med|low)\b/i)
  if (bang) {
    priority = PRIORITY_WORDS[bang[2].toLowerCase()]
    understood.push(`${priority} priority`)
  } else {
    const marks = take(text, /(^|\s)(!{2,3})(?=\s)/)
    if (marks) {
      priority = marks[2].length === 3 ? 'urgent' : 'high'
      understood.push(`${priority} priority`)
    }
  }

  // Estimated time: "2h", "1.5 hrs", "~3h", "90 min"
  let estimatedHours: number | undefined
  const hours = take(text, /(^|\s)~?(\d{1,2}(?:\.\d+)?)\s*(h|hr|hrs|hours?)\b/i)
  if (hours) {
    estimatedHours = Number(hours[2])
  } else {
    const minutes = take(text, /(^|\s)~?(\d{2,3})\s*(m|min|mins|minutes)\b/i)
    if (minutes) estimatedHours = Math.round((Number(minutes[2]) / 60) * 4) / 4
  }
  if (estimatedHours !== undefined && estimatedHours > 0 && estimatedHours <= 99) {
    understood.push(`~${estimatedHours}h`)
  } else {
    estimatedHours = undefined
  }

  // Due date and time
  const day = parseDay(text, now)
  const time = parseTime(text)
  let dueDate: Date | undefined
  if (day || time) {
    const base = day?.date ?? startOfDay(now)
    dueDate = new Date(base)
    if (time) dueDate.setHours(time.hours, time.minutes, 0, 0)
    else dueDate.setHours(23, 59, 0, 0)
    // A time alone that already passed today means tomorrow
    if (!day && time && dueDate.getTime() < now.getTime()) dueDate = addDays(dueDate, 1)
    understood.push([day?.label, time?.label].filter(Boolean).join(' '))
  }

  // Type from the words that stay in the title
  let type: Task['type'] = 'assignment'
  for (const [pattern, kind] of TYPE_WORDS) {
    if (pattern.test(text.value)) {
      type = kind
      break
    }
  }

  const title = text.value
    .replace(/\s+/g, ' ')
    .trim()
    // Words that only joined the date to the title
    .replace(/(\s+(due|by|on|at|for|before))+$/i, '')
    .replace(/^((due|by|on|at|for)\s+)+/i, '')
    .replace(/\s+(due|by|on|at|for|before)(?=\s+(due|by|on|at|for|before)\b)/gi, '')
    .trim()

  return { title, courseId, type, priority, dueDate, estimatedHours, understood }
}
