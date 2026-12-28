import { test } from 'node:test'
import assert from 'node:assert/strict'
import { csvCell, tasksToCsv } from '../lib/export-data'

test('cells that start like a formula cannot run in a spreadsheet', () => {
  assert.equal(csvCell('=HYPERLINK("http://x")'), `"'=HYPERLINK(""http://x"")"`)
  assert.equal(csvCell('+1'), "'+1")
  assert.equal(csvCell('-2'), "'-2")
  assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)")
})

test('commas, quotes and new lines are quoted', () => {
  assert.equal(csvCell('a, b'), '"a, b"')
  assert.equal(csvCell('say "hi"'), '"say ""hi"""')
  assert.equal(csvCell('two\nlines'), '"two\nlines"')
  assert.equal(csvCell(undefined), '')
  assert.equal(csvCell(4.5), '4.5')
})

test('tasks export has one header row and one row per task', () => {
  const csv = tasksToCsv([{
    id: '1', studentId: 's', title: 'Essay, draft', type: 'assignment', status: 'not_started',
    priority: 'high', courseCode: 'ENGL 1110', dueDate: new Date(2027, 0, 15, 17, 0),
  }])
  const lines = csv.split('\r\n')
  assert.equal(lines.length, 2)
  assert.equal(lines[0], 'Title,Course,Type,Status,Priority,Due,Completed,Estimated hours,Score')
  assert.equal(lines[1], '"Essay, draft",ENGL 1110,assignment,not_started,high,2027-01-15 17:00,,,')
})
