import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseQuickAdd } from '../lib/quick-add'

const courses = [
  { id: 'c-math', code: 'MATH 2050' },
  { id: 'c-comp', code: 'COMP 2003' },
  { id: 'c-engl', code: 'ENGL 1110' },
]

// Monday 28 December 2026, 10:00 local time
const now = new Date(2026, 11, 28, 10, 0)

function ymdhm(date?: Date) {
  if (!date) return undefined
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

test('reads course, weekday, time, priority and hours', () => {
  const result = parseQuickAdd('Lab report MATH 2050 due fri 5pm !high 2h', courses, now)
  assert.equal(result.title, 'Lab report')
  assert.equal(result.courseId, 'c-math')
  assert.equal(ymdhm(result.dueDate), '2027-01-01 17:00')
  assert.equal(result.priority, 'high')
  assert.equal(result.estimatedHours, 2)
  assert.equal(result.type, 'lab')
})

test('finds a course code written without the space', () => {
  const result = parseQuickAdd('essay draft engl1110 tomorrow', courses, now)
  assert.equal(result.courseId, 'c-engl')
  assert.equal(result.title, 'essay draft')
  assert.equal(ymdhm(result.dueDate), '2026-12-29 23:59')
})

test('reads month names in both orders and rolls past dates into next year', () => {
  assert.equal(ymdhm(parseQuickAdd('Midterm jan 15 9am', courses, now).dueDate), '2027-01-15 09:00')
  assert.equal(ymdhm(parseQuickAdd('Paper due 3rd March', courses, now).dueDate), '2027-03-03 23:59')
  assert.equal(ymdhm(parseQuickAdd('Party dec 30', courses, now).dueDate), '2026-12-30 23:59')
  assert.equal(ymdhm(parseQuickAdd('Old thing dec 1', courses, now).dueDate), '2027-12-01 23:59')
})

test('a weekday named today means next week', () => {
  assert.equal(ymdhm(parseQuickAdd('Seminar monday', courses, now).dueDate), '2027-01-04 23:59')
  assert.equal(ymdhm(parseQuickAdd('Seminar next wed', courses, now).dueDate), '2027-01-06 23:59')
})

test('relative days, noon and tonight', () => {
  assert.equal(ymdhm(parseQuickAdd('Read chapter 4 in 3 days noon', courses, now).dueDate), '2026-12-31 12:00')
  assert.equal(ymdhm(parseQuickAdd('Pack bag tonight', courses, now).dueDate), '2026-12-28 21:00')
  assert.equal(ymdhm(parseQuickAdd('Group check-in in 2 weeks', courses, now).dueDate), '2027-01-11 23:59')
})

test('a time alone that already passed means tomorrow', () => {
  assert.equal(ymdhm(parseQuickAdd('Call advisor 8am', courses, now).dueDate), '2026-12-29 08:00')
  assert.equal(ymdhm(parseQuickAdd('Call advisor 14:30', courses, now).dueDate), '2026-12-28 14:30')
})

test('guesses the task type from the title', () => {
  assert.equal(parseQuickAdd('Quiz 4 vector spaces', courses, now).type, 'quiz')
  assert.equal(parseQuickAdd('Final project demo', courses, now).type, 'project')
  assert.equal(parseQuickAdd('Read chapter 9', courses, now).type, 'reading')
  assert.equal(parseQuickAdd('COMP 2003 midterm', courses, now).type, 'exam')
  assert.equal(parseQuickAdd('Buy groceries', courses, now).type, 'assignment')
})

test('bang marks set priority and minutes become hours', () => {
  const urgent = parseQuickAdd('Submit form !!! 90 min', courses, now)
  assert.equal(urgent.priority, 'urgent')
  assert.equal(urgent.estimatedHours, 1.5)
  assert.equal(urgent.title, 'Submit form')
  assert.equal(parseQuickAdd('Email prof !!', courses, now).priority, 'high')
  assert.equal(parseQuickAdd('Email prof', courses, now).priority, 'medium')
})

test('words that are not dates stay in the title', () => {
  const result = parseQuickAdd('Assignment 3 linked lists', courses, now)
  assert.equal(result.title, 'Assignment 3 linked lists')
  assert.equal(result.dueDate, undefined)
  assert.deepEqual(result.understood, [])
})
