import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planToday } from '../lib/today-plan'
import type { Task } from '../lib/types'

const now = new Date(2027, 0, 4, 9)
function task(id: string, patch: Partial<Task>): Task {
  return { id, studentId: 's', title: id, type: 'assignment', status: 'not_started', priority: 'medium', ...patch }
}

test('overdue work comes first, then the soonest', () => {
  const plan = planToday([
    task('later', { dueDate: new Date(2027, 0, 20), priority: 'high' }),
    task('tomorrow', { dueDate: new Date(2027, 0, 5) }),
    task('overdue', { dueDate: new Date(2027, 0, 2), priority: 'low' }),
  ], now)
  assert.deepEqual(plan.map((item) => item.task.id), ['overdue', 'tomorrow', 'later'])
  assert.deepEqual(plan.map((item) => item.reason), ['Overdue', 'Due tomorrow', 'High priority'])
})

test('keeps to the time budget, but always plans one task', () => {
  const plan = planToday([
    task('a', { dueDate: new Date(2027, 0, 4, 17), estimatedHours: 2 }),
    task('b', { dueDate: new Date(2027, 0, 5), estimatedHours: 2 }),
    task('c', { dueDate: new Date(2027, 0, 6), estimatedHours: 0.5 }),
  ], now, 180)
  assert.deepEqual(plan.map((item) => item.task.id), ['a', 'c'])

  const big = planToday([task('project', { estimatedHours: 20 })], now, 60)
  assert.equal(big.length, 1)
  assert.equal(big[0].minutes, 120)
})

test('skips finished work', () => {
  assert.deepEqual(planToday([task('done', { status: 'completed' })], now), [])
})
