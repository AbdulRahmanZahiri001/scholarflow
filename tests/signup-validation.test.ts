import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateSignup } from '../lib/signup-validation'

const good = { email: ' Ada@Example.com ', password: 'correct horse', name: ' Ada ', goals: ['Better grades'] }

test('accepts a normal sign-up and tidies it', () => {
  const result = validateSignup(good)
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.value.email, 'ada@example.com')
  assert.equal(result.value.name, 'Ada')
  assert.equal(result.value.studentId, null)
  assert.deepEqual(result.value.goals, ['Better grades'])
})

test('rejects wrong types instead of crashing', () => {
  assert.equal(validateSignup(null).ok, false)
  assert.equal(validateSignup([]).ok, false)
  assert.equal(validateSignup({ ...good, email: 42 }).ok, false)
  assert.equal(validateSignup({ ...good, name: { first: 'Ada' } }).ok, false)
  assert.equal(validateSignup({ ...good, major: ['CS'] }).ok, false)
  assert.equal(validateSignup({ ...good, goals: 'all of them' }).ok, false)
  assert.equal(validateSignup({ ...good, goals: [1, 2] }).ok, false)
})

test('enforces the limits', () => {
  assert.equal(validateSignup({ ...good, email: 'not-an-email' }).ok, false)
  assert.equal(validateSignup({ ...good, password: 'short' }).ok, false)
  assert.equal(validateSignup({ ...good, password: 'x'.repeat(73) }).ok, false)
  assert.equal(validateSignup({ ...good, password: 'x'.repeat(72) }).ok, true)
  assert.equal(validateSignup({ ...good, name: 'a'.repeat(101) }).ok, false)
  assert.equal(validateSignup({ ...good, university: 'u'.repeat(151) }).ok, false)
  assert.equal(validateSignup({ ...good, goals: Array.from({ length: 11 }, (_, i) => `Goal ${i}`) }).ok, false)
})
