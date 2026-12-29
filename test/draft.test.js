import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSaver, isEmpty, newEntry, today } from '../docs/draft.js'

// Измислени записи; „паметта“ тук е обикновен списък
function fakeStore() {
  const writes = []
  const store = { writes, broken: false }
  store.save = async (session, entry) => {
    await new Promise((resolve) => setImmediate(resolve))
    if (store.broken) throw new Error('няма място')
    writes.push(entry)
  }
  return store
}

const typed = (entry, text) => ({ ...entry, gave: { ...entry.gave, text } })

test('датата е по часовника на телефона, не по Гринуич', () => {
  assert.equal(today(new Date(2026, 0, 5, 0, 30)), '2026-01-05')
})

test('само напълно празният запис е празен', () => {
  const entry = newEntry('2026-01-05')
  assert.ok(isEmpty(entry))
  assert.ok(!isEmpty(typed(entry, 'а')))
  assert.ok(!isEmpty({ ...entry, mood: { value: 1, private: false } }))
  assert.ok(!isEmpty({ ...entry, took: { text: '', private: true } }))
})

test('при бързо писане последното написано е записано', async () => {
  const store = fakeStore()
  const saver = createSaver(store.save)
  const entry = newEntry('2026-01-05')
  saver.put({}, typed(entry, 'Р'))
  saver.put({}, typed(entry, 'Ра'))
  await saver.put({}, typed(entry, 'Разходка'))
  assert.equal(store.writes.at(-1).gave.text, 'Разходка')
  assert.deepEqual(saver.unsaved(), [])
  await saver.put({}, typed(entry, 'Разходка с Иван'))
  assert.equal(store.writes.at(-1).gave.text, 'Разходка с Иван')
})

test('неуспешно записаният текст не се губи и се записва при следващия опит', async () => {
  const store = fakeStore()
  const saver = createSaver(store.save)
  store.broken = true
  await assert.rejects(saver.put({}, typed(newEntry('2026-01-05'), 'Разходка')))
  assert.equal(saver.unsaved()[0].gave.text, 'Разходка')
  store.broken = false
  await saver.flush()
  assert.equal(store.writes[0].gave.text, 'Разходка')
  assert.deepEqual(saver.unsaved(), [])
})

test('изтрит запис не се връща от чакащо записване', async () => {
  const store = fakeStore()
  const saver = createSaver(store.save)
  const first = newEntry('2026-01-05')
  const second = newEntry('2026-01-06')
  saver.put({}, typed(first, 'едно'))
  saver.put({}, typed(second, 'две'))
  await saver.drop(second.id)
  await saver.flush()
  assert.deepEqual(store.writes.map((entry) => entry.id), [first.id])
})
