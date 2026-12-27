// Asks the real models a few short questions with the key from .env.local: npm run test:ai
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { AI_MODELS, aiJson, aiStream, aiText } from '../lib/ai'

const problems: string[] = []
console.error = (...parts: unknown[]) => { problems.push(parts.join(' ')) }
beforeEach(() => { problems.length = 0 })
// The app hides small problems by trying another way. Here they must be visible.
const noProblems = () => assert.deepEqual(problems, [], 'Groq refused a setting or a model')

for (const model of AI_MODELS) {
  test(`${model}: short answer`, async () => {
    const answer = await aiText({ model, maxTokens: 400, messages: [{ role: 'user', content: 'What is 17 + 25? Answer with the number only.' }] })
    assert.match(answer, /42/)
    noProblems()
  })
  test(`${model}: thinking stays hidden`, async () => {
    const answer = await aiText({ model, think: true, maxTokens: 1500, messages: [{ role: 'user', content: 'What is 12 * 13? Answer with the number only.' }] })
    assert.match(answer, /156/)
    assert.doesNotMatch(answer, /<think>/)
    noProblems()
  })
  test(`${model}: JSON`, async () => {
    const value = await aiJson({ model, maxTokens: 400, messages: [{ role: 'user', content: 'Answer only with JSON: {"answer": <the number 2 + 2>}' }] }, (json) => json)
    assert.equal(Number(value.answer), 4)
    noProblems()
  })
  test(`${model}: streaming`, async () => {
    let answer = ''
    for await (const chunk of await aiStream({ model, maxTokens: 400, messages: [{ role: 'user', content: 'Say hello in one short sentence.' }] })) {
      answer += chunk.choices[0]?.delta?.content ?? ''
    }
    assert.ok(answer.trim().length > 1)
    noProblems()
  })
}
