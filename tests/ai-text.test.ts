import assert from 'node:assert/strict'
import { test } from 'node:test'
import { condenseSyllabus, createThinkingFilter, parseJsonObject, readProposedTasks, relevantPassages, spreadText, stripThinking } from '../lib/ai-text'

test('private thinking never reaches the student, however the stream is cut', () => {
  const answer = '<think>secret plan</think>Hello <b>you</b>, 1 < 2'
  for (let size = 1; size <= answer.length; size++) {
    const filter = createThinkingFilter()
    let shown = ''
    for (let at = 0; at < answer.length; at += size) shown += filter(answer.slice(at, at + size))
    shown += filter('', true)
    assert.equal(shown, 'Hello <b>you</b>, 1 < 2', `pieces of ${size}`)
  }
  assert.equal(stripThinking('<think>cut off'), '')
})

test('JSON is found inside fences and text, and broken JSON is refused', () => {
  assert.deepEqual(parseJsonObject('<think>{"no":1}</think>Sure!\n```json\n{"a":{"b":1}}\n```'), { a: { b: 1 } })
  assert.throws(() => parseJsonObject('{"cards":[{"front":"cut'))
  assert.throws(() => parseJsonObject('[1,2]'))
})

test('long texts are shortened over their whole length and stay in the limit', () => {
  const text = Array.from({ length: 2000 }, (_, index) => `line ${index}`).join('\n')
  const short = spreadText(text, 3000)
  assert.ok(short.length <= 3000)
  assert.ok(short.startsWith('line 0') && short.endsWith('line 1999') && short.includes('line 10'))
})

test('questions about a long document get the right passage', () => {
  const text = 'filler words here. '.repeat(3000) + 'Photosynthesis happens in chloroplasts.' + ' more filler text.'.repeat(3000)
  const found = relevantPassages(text, 'Where does photosynthesis happen?', 4000)
  assert.ok(found.length <= 4000)
  assert.ok(found.includes('chloroplasts'))
  assert.ok(relevantPassages(text, 'zzz', 4000).length <= 4000)
})

test('a long syllabus keeps its dates and grading', () => {
  const policy = 'Students are expected to behave respectfully at all times in class.\n'.repeat(600)
  const short = condenseSyllabus(`COMP 1000\n${policy}Essay due\nMarch 3\n${policy}Final exam 40%\n${policy}`, 6000)
  assert.ok(short.length <= 6000)
  for (const part of ['COMP 1000', 'Essay due', 'March 3', 'Final exam 40%']) assert.ok(short.includes(part), part)
})

test('proposed tasks are checked before the student sees them', () => {
  const { text, tasks, unfinished } = readProposedTasks('Plan:\n```tasks\n[{"title":"A","due":"2027-01-15","type":"exam","hours":2},{"title":"B","due":"soon","type":"hack","hours":-4},{"due":"2027-01-01"}]\n```')
  assert.equal(text, 'Plan:')
  assert.equal(unfinished, false)
  assert.deepEqual(tasks.map(({ title, due, type, hours }) => [title, due, type, hours]), [['A', '2027-01-15', 'exam', 2], ['B', undefined, 'other', undefined]])
  const partial = readProposedTasks('Plan:\n```tasks\n[{"title":"A"')
  assert.deepEqual([partial.text, partial.tasks.length, partial.unfinished], ['Plan:', 0, true])
})
