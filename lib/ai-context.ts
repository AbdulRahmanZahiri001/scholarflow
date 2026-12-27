import 'server-only'

import type { getAuthenticatedServerClient } from './server-clients'
import { keywords, relevantPassages } from './ai-text'

type Client = Awaited<ReturnType<typeof getAuthenticatedServerClient>>['client']
type Row = Record<string, unknown>

const clean = (value: unknown, length: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, length)

export function validTimeZone(value: unknown): string {
  if (typeof value !== 'string' || value.length > 60) return 'UTC'
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return value
  } catch {
    return 'UTC'
  }
}

/** YYYY-MM-DD and weekday where the student is, not where the server is. */
export function localDay(date: Date, timeZone: string): string {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
  return `${day} (${new Intl.DateTimeFormat('en', { timeZone, weekday: 'short' }).format(date)})`
}

/** What the assistant should know about this student: courses, grades, deadlines and events. */
export async function describeStudent(client: Client, userId: string, timeZone: string): Promise<string> {
  const now = new Date()
  const [profile, courses, grades, categories, tasks, events, sessions] = await Promise.all([
    client.from('student_profiles').select('name, major, year_of_study, university_name').eq('id', userId).maybeSingle(),
    client.from('courses').select('id, code, name, instructor, schedule').eq('student_id', userId).eq('status', 'active').limit(12),
    client.from('grade_entries').select('course_id, category_id, score, max_score').eq('student_id', userId).limit(300),
    client.from('grade_categories').select('id, weight, courses!inner(student_id)').eq('courses.student_id', userId).limit(300),
    client.from('tasks').select('title, type, priority, due_date, course_id, estimated_hours').eq('student_id', userId).neq('status', 'completed')
      .not('due_date', 'is', null).gte('due_date', new Date(now.getTime() - 14 * 86_400_000).toISOString()).order('due_date').limit(25),
    client.from('calendar_events').select('title, type, start_date').eq('student_id', userId).gte('start_date', now.toISOString())
      .lte('start_date', new Date(now.getTime() + 14 * 86_400_000).toISOString()).order('start_date').limit(12),
    client.from('study_sessions').select('minutes').eq('student_id', userId).gte('started_at', new Date(now.getTime() - 7 * 86_400_000).toISOString()).limit(200),
  ])

  const weights = new Map(((categories.data ?? []) as Row[]).map((row) => [row.id, Number(row.weight) || 0]))
  const courseRows = (courses.data ?? []) as Row[]
  const codeOf = new Map(courseRows.map((row) => [row.id, clean(row.code, 30)]))

  const courseLines = courseRows.map((course) => {
    let points = 0
    let weight = 0
    for (const grade of (grades.data ?? []) as Row[]) {
      if (grade.course_id !== course.id || grade.score === null) continue
      const share = weights.get(grade.category_id) || 1
      points += (Number(grade.score) / (Number(grade.max_score) || 100)) * 100 * share
      weight += share
    }
    return `- ${clean(course.code, 30)}: ${clean(course.name, 80)}${course.instructor ? `, ${clean(course.instructor, 50)}` : ''}${weight ? `, current grade ${(points / weight).toFixed(0)}%` : ''}${course.schedule ? `, class ${clean(course.schedule, 60)}` : ''}`
  })
  const taskLines = ((tasks.data ?? []) as Row[]).map((task) => {
    const due = new Date(String(task.due_date))
    return `- ${localDay(due, timeZone)}${due < now ? ' OVERDUE' : ''}: ${clean(task.title, 90)} [${task.type}, ${task.priority}${codeOf.get(task.course_id) ? `, ${codeOf.get(task.course_id)}` : ''}${task.estimated_hours ? `, ${task.estimated_hours} h` : ''}]`
  })
  const eventLines = ((events.data ?? []) as Row[]).map((event) => `- ${localDay(new Date(String(event.start_date)), timeZone)}: ${clean(event.title, 80)} [${event.type}]`)
  const studied = ((sessions.data ?? []) as Row[]).reduce((sum, row) => sum + Number(row.minutes), 0)
  const about = [clean(profile.data?.major, 60), profile.data?.year_of_study ? `year ${profile.data.year_of_study}` : '', clean(profile.data?.university_name, 80)].filter(Boolean).join(', ')

  return [
    `Student: ${clean(profile.data?.name, 40) || 'unknown'}${about ? ` (${about})` : ''}`,
    `Focus time in the last 7 days: ${studied} minutes`,
    `Active courses:\n${courseLines.join('\n') || '- none yet'}`,
    `Open tasks with a due date:\n${taskLines.join('\n') || '- none'}`,
    eventLines.length ? `Events in the next 14 days:\n${eventLines.join('\n')}` : '',
  ].filter(Boolean).join('\n\n').slice(0, 5_000)
}

/** Passages from the student's own notes that fit the question. */
export async function findNotes(client: Client, question: string, maxLength: number): Promise<string> {
  const words = keywords(question)
  if (words.length === 0) return ''
  const { data, error } = await client.rpc('search_my_notes', { p_words: words, p_limit: 3 })
  if (error) {
    console.error('[ai] note search failed:', error.message)
    return ''
  }
  const notes = (data ?? []) as Row[]
  const share = Math.floor(maxLength / Math.max(1, notes.length)) - 80
  return notes.map((note) => (
    `Note "${clean(note.title, 100)}"${note.course_code ? ` (${clean(note.course_code, 30)})` : ''}:\n${relevantPassages(String(note.content ?? ''), question, share)}`
  )).join('\n\n')
}
