// Runs against a local Supabase with every migration applied: npm run test:db
import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = process.env.TEST_SUPABASE_URL ?? 'http://127.0.0.1:54321'
const key = process.env.TEST_SUPABASE_ANON_KEY ?? ''
assert.match(url, /^http:\/\/(127\.0\.0\.1|localhost):/, 'Only run these tests on a local Supabase')

const connect = () => createClient(url, key, { auth: { persistSession: false } })
let alice: SupabaseClient, bob: SupabaseClient, aliceId = '', bobId = '', bobEmail = ''

async function signUp(client: SupabaseClient, name: string) {
  const email = `${name}-${crypto.randomUUID()}@example.test`.toLowerCase()
  const { data, error } = await client.auth.signUp({ email, password: 'test-password-1', options: { data: { name } } })
  assert.ifError(error)
  return { id: data.user!.id, email }
}

before(async () => {
  alice = connect()
  bob = connect()
  aliceId = (await signUp(alice, 'Alice')).id
  const account = await signUp(bob, 'Bob')
  bobId = account.id
  bobEmail = account.email
})

test('students cannot become administrators', async () => {
  assert.ok((await bob.from('student_profiles').update({ is_admin: true }).eq('id', bobId)).error)
  await bob.from('student_profiles').delete().eq('id', bobId)
  const { data } = await bob.from('student_profiles').insert({ id: bobId, name: 'Bob', email: 'boss@example.test', is_admin: true }).select().single()
  assert.equal(data.is_admin, false)
  assert.equal(data.email, bobEmail, 'the profile email must be the login email')
  assert.ok((await bob.rpc('admin_overview')).error)
})

test('private rows stay private', async () => {
  const course = crypto.randomUUID()
  const rows: Array<[string, Record<string, unknown>]> = [
    ['courses', { id: course, code: 'A', name: 'A', semester: 'Fall', year: 2027 }],
    ['tasks', { title: 'Secret' }],
    ['calendar_events', { title: 'Secret', start_date: '2027-01-01T00:00:00Z' }],
    ['ai_chats', { title: 'Secret', messages: [] }],
    ['flashcard_decks', { title: 'Secret', cards: [] }],
    ['study_sessions', { minutes: 25, started_at: '2027-01-01T00:00:00Z' }],
    ['audio_study_items', { title: 'Secret' }],
  ]
  for (const [table, row] of rows) {
    assert.ifError((await alice.from(table).insert({ ...row, student_id: aliceId })).error)
    assert.equal((await alice.from(table).select()).data?.length, 1, `${table}: the owner sees it`)
    assert.deepEqual((await bob.from(table).select()).data, [], `${table}: others see nothing`)
    assert.deepEqual((await connect().from(table).select()).data ?? [], [], `${table}: visitors see nothing`)
    assert.ok((await bob.from(table).insert({ ...row, id: crypto.randomUUID(), student_id: aliceId })).error, `${table}: nobody writes for someone else`)
  }
  assert.ifError((await alice.from('notes').insert({ author_id: aliceId, title: 'Secret', content: 'x' })).error)
  assert.deepEqual((await bob.from('notes').select().eq('author_id', aliceId)).data, [])
})

test('support chats are private and cannot be faked', async () => {
  assert.ifError((await alice.from('support_messages').insert({ student_id: aliceId, content: 'Help' })).error)
  assert.deepEqual((await bob.from('support_messages').select()).data, [])
  assert.ok((await alice.from('support_messages').insert({ student_id: aliceId, from_admin: true, content: 'Fake' })).error)
  assert.ok((await alice.from('support_messages').delete().eq('student_id', aliceId)).error)
})

test('chat uses real names, needs membership and stops floods', async () => {
  const { data: room } = await alice.from('chat_rooms').insert({ name: 'Test', type: 'general', created_by: aliceId }).select().single()
  const send = (client: SupabaseClient, sender: string, extra = {}) =>
    client.from('chat_messages').insert({ room_id: room.id, sender_id: sender, sender_name: 'Dean of Science', content: 'Hi', ...extra }).select().single()
  assert.ok((await send(bob, bobId)).error, 'Bob is not a member yet')
  assert.ifError((await bob.from('room_members').insert({ room_id: room.id, student_id: bobId })).error)
  assert.ok((await send(bob, aliceId)).error, 'Bob cannot write as Alice')
  const { data: message } = await send(bob, bobId, { created_at: '2020-01-01T00:00:00Z' })
  assert.equal(message.sender_name, 'Bob')
  assert.equal(new Date(message.created_at).getFullYear() >= 2026, true)
  const results = []
  for (let i = 0; i < 31; i++) results.push((await send(bob, bobId)).error)
  assert.ok(results.at(-1), 'the flood must be stopped')
  const { data: counts } = await alice.rpc('room_member_counts')
  assert.equal(counts.find((row: { room_id: string }) => row.room_id === room.id).members, 1)
})

test('AI requests are limited per student, also when sent at once', async () => {
  const results = await Promise.all(Array.from({ length: 25 }, () => alice.rpc('use_ai_request')))
  const allowed = results.filter(({ data }) => data === 'ok').length
  // The clock may move to the next minute during the test
  assert.ok(allowed === 10 || allowed === 20, `allowed ${allowed}`)
  assert.equal((await bob.rpc('use_ai_request')).data, 'ok', 'other students are not affected')
  assert.ok((await alice.from('ai_usage').delete().eq('student_id', aliceId)).error)
  assert.ok((await connect().rpc('use_ai_request')).error)
})

test('oversized data is refused', async () => {
  assert.ok((await alice.from('notes').insert({ author_id: aliceId, title: 'Big', content: 'x'.repeat(300_001) })).error)
  assert.ok((await alice.from('tasks').insert({ student_id: aliceId, title: 'x'.repeat(501) })).error)
})

test('importing a syllabus again keeps finished work', async () => {
  const course = crypto.randomUUID()
  await alice.from('courses').insert({ id: course, student_id: aliceId, code: 'S', name: 'S', semester: 'Fall', year: 2027 })
  const load = () => alice.rpc('save_syllabus_import', {
    p_course_id: course, p_file_name: 'a.txt', p_file_url: null, p_file_size: null, p_extracted_data: {}, p_categories: [],
    p_tasks: ['One', 'Two'].map((title) => ({ id: crypto.randomUUID(), title, type: 'exam', status: 'not_started', priority: 'high', due_date: '2027-04-10T23:59:00Z', tags: ['syllabus-import'] })),
  })
  assert.ifError((await load()).error)
  await alice.from('tasks').update({ score: 91 }).eq('course_id', course).eq('title', 'One')
  assert.ifError((await load()).error)
  const { data } = await alice.from('tasks').select('title, score').eq('course_id', course).order('title')
  assert.deepEqual(data, [{ title: 'One', score: 91 }, { title: 'Two', score: null }])
})

test('the assistant finds only the student\'s own notes', async () => {
  await alice.from('notes').insert({ author_id: aliceId, title: 'Zebra biology', content: 'Zebras have stripes.' })
  const search = (client: SupabaseClient, words: string[]) => client.rpc('search_my_notes', { p_words: words })
  assert.equal((await search(alice, ['zebra'])).data[0].title, 'Zebra biology')
  assert.deepEqual((await search(bob, ['zebra'])).data, [])
  assert.deepEqual((await search(alice, ["x' | !", 'a', ''])).data, [], 'strange words are harmless')
  assert.ok((await search(connect(), ['zebra'])).error)
})

test('account deletion works', async () => {
  assert.ifError((await alice.rpc('delete_current_account')).error)
  assert.deepEqual((await alice.from('courses').select()).data, [])
})
