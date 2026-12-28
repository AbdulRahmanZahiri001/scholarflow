import { addDays, addWeeks, startOfWeek } from 'date-fns'
import type { Course, StudySession, Task } from './types'
import { getEffectiveTaskStatus } from './utils'

/** Weeks start on Monday, as on the Focus page. */
export function weekStart(date: Date): Date {
  return startOfWeek(date, { weekStartsOn: 1 })
}

function within(date: Date | undefined, start: Date, end: Date): boolean {
  return date !== undefined && date >= start && date < end
}

export interface CourseWeek {
  course: Pick<Course, 'id' | 'code' | 'name' | 'color'>
  completed: number
  open: number
  focusMinutes: number
}

export interface WeekSummary {
  start: Date
  end: Date
  completed: Task[]
  /** Monday first */
  focusByDay: number[]
  focusTotal: number
  sessionsCount: number
  /** Not done, due in the week after this one */
  dueNextWeek: Task[]
  /** Not done, due during this week */
  stillOpen: Task[]
  byCourse: CourseWeek[]
}

export function summarizeWeek(
  tasks: Task[],
  sessions: StudySession[],
  courses: Array<Pick<Course, 'id' | 'code' | 'name' | 'color'>>,
  start: Date,
): WeekSummary {
  const end = addWeeks(start, 1)
  const nextEnd = addWeeks(start, 2)

  const completed = tasks
    .filter((task) => task.status === 'completed' && within(task.completedAt ? new Date(task.completedAt) : undefined, start, end))
    .sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime())

  const weekSessions = sessions.filter((session) => within(session.startedAt, start, end))
  const focusByDay = Array.from({ length: 7 }, (_, index) => {
    const dayStart = addDays(start, index)
    const dayEnd = addDays(start, index + 1)
    return weekSessions.filter((session) => within(session.startedAt, dayStart, dayEnd)).reduce((sum, session) => sum + session.minutes, 0)
  })

  const notDone = tasks.filter((task) => task.status !== 'completed')
  const byDue = (a: Task, b: Task) => (a.dueDate?.getTime() ?? 0) - (b.dueDate?.getTime() ?? 0)

  const byCourse = courses.map((course) => ({
    course,
    completed: completed.filter((task) => task.courseId === course.id).length,
    open: notDone.filter((task) => task.courseId === course.id).length,
    focusMinutes: weekSessions.filter((session) => session.courseId === course.id).reduce((sum, session) => sum + session.minutes, 0),
  })).filter((row) => row.completed || row.open || row.focusMinutes)

  return {
    start,
    end,
    completed,
    focusByDay,
    focusTotal: focusByDay.reduce((sum, minutes) => sum + minutes, 0),
    sessionsCount: weekSessions.length,
    dueNextWeek: notDone.filter((task) => within(task.dueDate, end, nextEnd)).sort(byDue),
    stillOpen: notDone.filter((task) => within(task.dueDate, start, end)).sort(byDue),
    byCourse,
  }
}

/** Tasks finished in each of the last `weeks` weeks, oldest first, ending with the week of `now`. */
export function completedPerWeek(tasks: Task[], now: Date, weeks = 8): Array<{ start: Date; count: number }> {
  const current = weekStart(now)
  return Array.from({ length: weeks }, (_, index) => {
    const start = addWeeks(current, index - weeks + 1)
    const end = addWeeks(start, 1)
    return {
      start,
      count: tasks.filter((task) => task.status === 'completed' && within(task.completedAt ? new Date(task.completedAt) : undefined, start, end)).length,
    }
  })
}

export function overdueNow(tasks: Task[]): Task[] {
  return tasks.filter((task) => getEffectiveTaskStatus(task) === 'overdue')
}
