import { format } from 'date-fns'
import type { CalendarEvent, Course, GradeEntry, Note, Task } from './types'

export interface ExportInput {
  tasks: Task[]
  courses: Course[]
  notes: Note[]
  calendarEvents: CalendarEvent[]
  gradeEntries: GradeEntry[]
  authorId?: string
}

/** A spreadsheet cell: quoted when needed, and never read as a formula. */
export function csvCell(value: unknown): string {
  if (value === undefined || value === null) return ''
  let text = value instanceof Date ? value.toISOString() : String(value)
  // A leading = + - @ makes Excel and Sheets run the cell as a formula
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')
}

export function tasksToCsv(tasks: Task[]): string {
  return toCsv(
    ['Title', 'Course', 'Type', 'Status', 'Priority', 'Due', 'Completed', 'Estimated hours', 'Score'],
    tasks.map((task) => [
      task.title,
      task.courseCode ?? '',
      task.type,
      task.status,
      task.priority,
      task.dueDate ? format(task.dueDate, 'yyyy-MM-dd HH:mm') : '',
      task.completedAt ? format(task.completedAt, 'yyyy-MM-dd HH:mm') : '',
      task.estimatedHours ?? '',
      task.score ?? '',
    ]),
  )
}

export function gradesToCsv(courses: Course[], entries: GradeEntry[]): string {
  const codeById = new Map(courses.map((course) => [course.id, course.code]))
  return toCsv(
    ['Course', 'Category', 'Item', 'Score', 'Out of', 'Weight', 'Graded'],
    entries.map((entry) => [
      codeById.get(entry.courseId) ?? '',
      entry.categoryName,
      entry.title,
      entry.score ?? '',
      entry.maxScore,
      entry.weight ?? '',
      entry.gradedAt ? format(entry.gradedAt, 'yyyy-MM-dd') : '',
    ]),
  )
}

/** Everything the student owns, in one JSON file they can keep or move. */
export function buildFullExport(input: ExportInput): string {
  const ownNotes = input.notes.filter((note) => !input.authorId || note.authorId === input.authorId)
  return JSON.stringify({
    app: 'ScholarFlow',
    exportedAt: new Date().toISOString(),
    courses: input.courses,
    tasks: input.tasks,
    grades: input.gradeEntries,
    calendarEvents: input.calendarEvents,
    notes: ownNotes.map((note) => ({
      id: note.id,
      title: note.title,
      courseCode: note.courseCode,
      tags: note.tags,
      content: note.content,
      type: note.type,
      createdAt: note.createdAt,
      updatedAt: note.updatedAt,
    })),
  }, null, 2)
}

export function downloadFile(fileName: string, content: string, type: string) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Some browsers start the download after click returns
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function exportFileName(kind: string, extension: string): string {
  return `scholarflow-${kind}-${format(new Date(), 'yyyy-MM-dd')}.${extension}`
}
