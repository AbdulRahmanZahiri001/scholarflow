import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseSchedule } from '../lib/class-schedule'

test('reads the days and both times', () => {
  assert.deepEqual(parseSchedule('Mon / Wed / Fri  9:00–9:50 AM'), { days: [1, 3, 5], startTime: '09:00', endTime: '09:50' })
  assert.deepEqual(parseSchedule('Tue / Thu  11:00 AM–12:15 PM'), { days: [2, 4], startTime: '11:00', endTime: '12:15' })
})

test('a start time with no AM or PM shares the end time\'s', () => {
  assert.deepEqual(parseSchedule('Mon / Wed  1:00–2:15 PM'), { days: [1, 3], startTime: '13:00', endTime: '14:15' })
  assert.deepEqual(parseSchedule('TTh 11:00-12:15 PM'), { days: [2, 4], startTime: '11:00', endTime: '12:15' })
})

test('gives up on text it cannot read', () => {
  assert.equal(parseSchedule('Online, any time'), null)
  assert.equal(parseSchedule('9:00-10:00'), null)
})
