import { test } from 'node:test'
import assert from 'node:assert/strict'
import { completedPerWeek, summarizeWeek, weekStart } from '../lib/weekly-review'
import type { Task } from '../lib/types'

const course = { id: 'c1', code: 'COMP 2003', name: 'Programming II', color: '#6366f1' }
function task(id: string, patch: Partial<Task>): Task {
  return { id, studentId: 's', title: id, type: 'assignment', status: 'not_started', priority: 'medium', ...patch }
}

// Wednesday 30 December 2026
const now = new Date(2026, 11, 30, 12)
const monday = weekStart(now)

test('weeks start on Monday', () => {
  assert.equal(monday.getDay(), 1)
  assert.equal(monday.getDate(), 28)
})

test('a week summary counts finished work, focus by day and what comes next', () => {
  const tasks = [
    task('done-this-week', { status: 'completed', completedAt: new Date(2026, 11, 29, 9), courseId: 'c1' }),
    task('done-last-week', { status: 'completed', completedAt: new Date(2026, 11, 27, 9) }),
    task('due-this-week', { dueDate: new Date(2027, 0, 2, 17), courseId: 'c1' }),
    task('due-next-week', { dueDate: new Date(2027, 0, 6, 17) }),
    task('due-later', { dueDate: new Date(2027, 0, 20, 17) }),
  ]
  const sessions = [
    { id: 'a', minutes: 25, startedAt: new Date(2026, 11, 28, 10), courseId: 'c1' },
    { id: 'b', minutes: 50, startedAt: new Date(2026, 11, 30, 10) },
    { id: 'c', minutes: 99, startedAt: new Date(2026, 11, 27, 10) },
  ]
  const summary = summarizeWeek(tasks, sessions, [course], monday)
  assert.deepEqual(summary.completed.map((t) => t.id), ['done-this-week'])
  assert.deepEqual(summary.focusByDay, [25, 0, 50, 0, 0, 0, 0])
  assert.equal(summary.focusTotal, 75)
  assert.deepEqual(summary.stillOpen.map((t) => t.id), ['due-this-week'])
  assert.deepEqual(summary.dueNextWeek.map((t) => t.id), ['due-next-week'])
  assert.deepEqual(summary.byCourse, [{ course, completed: 1, open: 1, focusMinutes: 25 }])
})

test('finished tasks per week, oldest first', () => {
  const tasks = [
    task('a', { status: 'completed', completedAt: new Date(2026, 11, 29) }),
    task('b', { status: 'completed', completedAt: new Date(2026, 11, 22) }),
    task('c', { status: 'completed', completedAt: new Date(2026, 11, 23) }),
    task('d', { status: 'not_started' }),
  ]
  const weeks = completedPerWeek(tasks, now, 3)
  assert.deepEqual(weeks.map((w) => w.count), [0, 2, 1])
  assert.equal(weeks[2].start.getTime(), monday.getTime())
})
