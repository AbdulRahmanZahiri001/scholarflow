import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AI_VOICES, isAiVoice, listBrowserVoices, pickHostVoices, splitForSpeech, type VoiceInfo } from '../lib/podcast-voices'

const voice = (name: string, lang = 'en-US', localService = true): VoiceInfo => ({ name, lang, localService })

test('prefers natural voices over old ones', () => {
  const voices = [
    voice('Samantha'),
    voice('Daniel', 'en-GB'),
    voice('Microsoft Ava Online (Natural) - English (United States)', 'en-US', false),
    voice('Microsoft Andrew Online (Natural) - English (United States)', 'en-US', false),
  ]
  const [alex, jordan] = pickHostVoices(voices)
  assert.match(alex!.name, /Ava/)
  assert.match(jordan!.name, /Andrew/)
})

test('uses Apple premium voices when they are installed', () => {
  const voices = [voice('Samantha'), voice('Zoe (Premium)'), voice('Evan (Enhanced)'), voice('Fred')]
  const [alex, jordan] = pickHostVoices(voices)
  assert.equal(alex!.name, 'Zoe (Premium)')
  assert.equal(jordan!.name, 'Evan (Enhanced)')
})

test('never picks novelty voices or the same voice twice', () => {
  const voices = [voice('Bubbles'), voice('Zarvox'), voice('Karen', 'en-AU'), voice('Kathy')]
  const [alex, jordan] = pickHostVoices(voices)
  assert.equal(alex!.name, 'Karen')
  assert.equal(jordan, null)
})

test('falls back to two different voices when no name is known', () => {
  const voices = [voice('Voice One'), voice('Voice Two')]
  const [alex, jordan] = pickHostVoices(voices)
  assert.ok(alex && jordan)
  assert.notEqual(alex, jordan)
})

test('handles a browser with no voices', () => {
  assert.deepEqual(pickHostVoices([]), [null, null])
})

test('keeps short lines whole', () => {
  assert.deepEqual(splitForSpeech('  Okay,   that is wild.  '), ['Okay, that is wild.'])
})

test('splits long lines at sentence ends without passing the limit', () => {
  const line = 'First sentence is here. '.repeat(12).trim()
  const pieces = splitForSpeech(line, 60)
  assert.ok(pieces.length > 1)
  for (const piece of pieces) assert.ok(piece.length <= 60, piece)
  assert.equal(pieces.join(' '), line)
})

test('breaks one very long sentence at words', () => {
  const sentence = `${'word '.repeat(80).trim()}.`
  const pieces = splitForSpeech(sentence, 50)
  for (const piece of pieces) assert.ok(piece.length <= 50, piece)
  assert.equal(pieces.join(' '), sentence)
})

test('knows the AI voices', () => {
  assert.equal(isAiVoice('hannah'), true)
  assert.equal(isAiVoice('Fritz-PlayAI'), false)
  assert.equal(AI_VOICES.length, 6)
})

test('lists English voices, natural first, without novelty voices', () => {
  const voices = [voice('Bubbles'), voice('Thomas', 'fr-FR'), voice('Samantha'), voice('Google US English', 'en-US', false), voice('Ava (Premium)')]
  assert.deepEqual(listBrowserVoices(voices).map(item => item.name), ['Ava (Premium)', 'Google US English', 'Samantha'])
})
