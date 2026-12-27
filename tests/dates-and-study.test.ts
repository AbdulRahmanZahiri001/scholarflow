import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dueCards, reviewCard } from '../lib/flashcard-review'
import { buildICS } from '../lib/ics-export'
import { icsEventsToTasks, parseICS } from '../lib/ics-parser'
import { calculateStreak } from '../lib/streak'
import type { FlashcardDeck, Task } from '../lib/types'
import { parseLocalDate } from '../lib/utils'

// The npm script runs these in Newfoundland time, where UTC mistakes move dates a day back

test('syllabus dates stay on the written day', () => {
  for (const value of ['2027-04-10', '2027-04-10T00:00:00.000Z']) {
    const date = parseLocalDate(value)
    assert.deepEqual([date.getFullYear(), date.getMonth(), date.getDate(), date.getHours()], [2027, 3, 10, 23])
  }
  assert.equal(parseLocalDate('2027-04-10T14:30:00Z').getHours(), 14)
})

test('streak counts days in a row, across month ends', () => {
  const daysAgo = (days: number) => {
    const date = new Date()
    date.setDate(date.getDate() - days)
    return date
  }
  const done = (...days: number[]) => days.map((day) => ({ status: 'completed', completedAt: daysAgo(day) }) as Task)
  assert.equal(calculateStreak(done(...Array(40).keys())), 40)
  assert.equal(calculateStreak(done(1, 2)), 2)
  assert.equal(calculateStreak(done(2, 3)), 0)
  assert.equal(calculateStreak(done(0, 2), [{ id: 'a', minutes: 25, startedAt: daysAgo(1) }]), 3)
})

test('known cards wait longer, missed cards return at once', () => {
  const now = new Date(2027, 0, 10, 15, 0)
  const first = reviewCard(undefined, true, now)
  assert.equal(first.box, 1)
  assert.equal(new Date(first.due).getDate(), 11)
  const second = reviewCard(first, true, now)
  assert.equal(new Date(second.due).getDate(), 13)
  const missed = reviewCard(second, false, now)
  assert.equal(missed.box, 0)
  const deck = { cards: [{}, {}, {}], reviews: { 0: second, 1: missed } } as unknown as FlashcardDeck
  assert.deepEqual(dueCards(deck, now), [1, 2])
})

test('exported calendars can be read back and follow the format', () => {
  const file = buildICS([
    { id: '1', studentId: 's', title: 'Essay; part 1, draft ' + 'é'.repeat(80), type: 'deadline', startDate: new Date(2027, 1, 10, 23, 59), allDay: true },
    { id: '2', studentId: 's', title: 'Lecture', type: 'class', startDate: new Date(2027, 1, 11, 9, 0), allDay: false },
  ])
  assert.ok(file.split('\r\n').every((line) => Buffer.byteLength(line) <= 75))
  const tasks = icsEventsToTasks(parseICS(file), 's')
  assert.equal(tasks.length, 2)
  assert.ok(tasks[0].title.startsWith('Essay; part 1, draft'))
  assert.equal(tasks[0].dueDate?.getDate(), 10)
  assert.equal(tasks[1].dueDate?.getHours(), 9)
})
