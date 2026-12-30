import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import * as vault from '../docs/vault.js'

// Всичко тук е измислено и живее само в паметта на теста
const MARIA = { kind: 'pin', secret: '0427', question: 'Първото куче?', answer: 'Шаро' }
const ENTRY = { date: '2026-01-05', text: 'Разходка с Иван' }

beforeEach(() => vault.wipeDiary())

function readRaw() {
  return new Promise((resolve) => {
    indexedDB.open('dnevnik-db').onsuccess = ({ target: { result: db } }) => {
      const tx = db.transaction(['meta', 'entries'])
      const meta = tx.objectStore('meta').getAll()
      const entries = tx.objectStore('entries').getAll()
      tx.oncomplete = () => { db.close(); resolve({ meta: meta.result, entries: entries.result }) }
    }
  })
}

function putRaw(row) {
  return new Promise((resolve) => {
    indexedDB.open('dnevnik-db').onsuccess = ({ target: { result: db } }) => {
      const tx = db.transaction('entries', 'readwrite')
      tx.objectStore('entries').put(row)
      tx.oncomplete = () => { db.close(); resolve() }
    }
  })
}

const allBytes = (value) => {
  if (value instanceof ArrayBuffer) return Buffer.from(value).toString('latin1')
  if (ArrayBuffer.isView(value)) return Buffer.from(value).toString('latin1')
  if (value && typeof value === 'object') return Object.values(value).map(allBytes).join('|')
  return Buffer.from(String(value)).toString('latin1')
}

test('само верният ПИН отваря и записите се връщат', async () => {
  const { session } = await vault.createDiary(MARIA)
  const saved = await vault.saveEntry(session, ENTRY)
  const lock = await vault.readLock()
  for (const wrong of ['', '427', '0428', '0427 ']) assert.equal(await vault.unlock(lock, wrong), null)
  const opened = await vault.unlock(lock, '0427')
  assert.deepEqual(await vault.loadEntries(opened), { entries: [saved], damaged: [] })
})

test('в паметта не стоят открито текст, дата, ПИН или отговор', async () => {
  const { session } = await vault.createDiary({ ...MARIA, secret: '04270427042704270427' })
  await vault.saveEntry(session, ENTRY)
  const stored = allBytes(await readRaw())
  const visible = (text) => stored.includes(Buffer.from(text).toString('latin1'))
  assert.ok(visible('Първото куче?'), 'проверката наистина вижда съдържанието')
  for (const secret of ['Разходка', '2026-01-05', '04270427042704270427', 'Шаро', 'шаро']) {
    assert.ok(!visible(secret), secret)
  }
  assert.equal(session.key.extractable, false)
})

test('тайният отговор отваря без значение от главни букви и интервали', async () => {
  const { session } = await vault.createDiary({ ...MARIA, answer: 'Старият Шаро' })
  const saved = await vault.saveEntry(session, ENTRY)
  const lock = await vault.readLock()
  assert.equal(await vault.openWithAnswer(lock, 'Мурджо'), null)
  const raw = await vault.openWithAnswer(lock, '  старият   ШАРО ')
  const changed = await vault.changeLock(lock, raw, { kind: 'password', secret: 'нова парола', question: MARIA.question })
  assert.deepEqual((await vault.loadEntries(changed.session)).entries, [saved])
  const latest = await vault.readLock()
  assert.equal(latest.kind, 'password')
  assert.equal(await vault.unlock(latest, '0427'), null)
  assert.ok(await vault.unlock(latest, 'нова парола'))
  assert.ok(await vault.openWithAnswer(latest, 'старият шаро'), 'непроменен отговор остава')
})

test('смяна само на въпроса: старият отговор спира, ПИН-ът остава', async () => {
  const { lock } = await vault.createDiary(MARIA)
  const raw = await vault.openWithSecret(lock, '0427')
  await vault.changeLock(lock, raw, { kind: 'pin', question: 'Друг въпрос?', answer: 'Друг отговор' })
  const latest = await vault.readLock()
  assert.ok(await vault.unlock(latest, '0427'))
  assert.equal(await vault.openWithAnswer(latest, 'Шаро'), null)
  await vault.changeLock(latest, raw, { kind: 'pin', question: '' })
  assert.equal((await vault.readLock()).answer, null)
})

test('нов дневник никога не се създава върху съществуващ', async () => {
  const { session } = await vault.createDiary(MARIA)
  const saved = await vault.saveEntry(session, ENTRY)
  await assert.rejects(vault.createDiary({ ...MARIA, secret: '9999' }), vault.DiaryChangedError)
  const opened = await vault.unlock(await vault.readLock(), '0427')
  assert.deepEqual((await vault.loadEntries(opened)).entries, [saved])
})

test('след изтриване стар отворен прозорец не може да пише в новия дневник', async () => {
  const old = await vault.createDiary(MARIA)
  await vault.saveEntry(old.session, ENTRY)
  await vault.wipeDiary()
  assert.deepEqual(await readRaw(), { meta: [], entries: [] })
  const fresh = await vault.createDiary({ ...MARIA, secret: '1111' })
  const saved = await vault.saveEntry(fresh.session, ENTRY)
  await assert.rejects(vault.saveEntry(old.session, ENTRY), vault.DiaryChangedError)
  await assert.rejects(vault.deleteEntry(old.session, saved.id), vault.DiaryChangedError)
  const raw = await vault.openWithSecret(old.lock, '0427')
  await assert.rejects(vault.changeLock(old.lock, raw, MARIA), vault.DiaryChangedError)
  assert.deepEqual((await vault.loadEntries(fresh.session)).entries, [saved])
})

test('поправка пази същия запис, триене маха само него, повреден се съобщава', async () => {
  const { session } = await vault.createDiary(MARIA)
  const first = await vault.saveEntry(session, ENTRY)
  const second = await vault.saveEntry(session, { ...ENTRY, date: '2026-01-06' })
  const fixed = await vault.saveEntry(session, { ...first, text: 'Поправено' })
  assert.equal(fixed.id, first.id)
  const { entries } = await readRaw()
  // Шифър от друг запис, подпъхнат под това id, не се приема
  await putRaw({ ...entries.find((row) => row.id === first.id), id: second.id })
  assert.deepEqual(await vault.loadEntries(session), { entries: [fixed], damaged: [second.id] })
  await vault.deleteEntry(session, second.id)
  assert.deepEqual(await vault.loadEntries(session), { entries: [fixed], damaged: [] })
})

test('въпросите се пазят шифровани, без да засягат записите и заключването', async () => {
  const { lock, session } = await vault.createDiary(MARIA)
  const entry = await vault.saveEntry(session, ENTRY)
  assert.deepEqual(await vault.loadQuestions(session), { questions: null, damaged: false })
  const questions = [{ id: 'q', title: 'How did Maria sleep?', type: 'number' }]
  await vault.saveQuestions(session, questions)
  const raw = await vault.openWithSecret(lock, '0427')
  const changed = await vault.changeLock(lock, raw, { ...MARIA, secret: '1111' })
  assert.deepEqual(await vault.loadQuestions(changed.session), { questions, damaged: false })
  assert.deepEqual((await vault.loadEntries(changed.session)).entries, [entry])
  assert.ok(!allBytes((await readRaw()).meta).includes('Maria sleep'))
})

test('след изтриване: първоначалните въпроси, а стар прозорец не може да ги смени', async () => {
  const old = await vault.createDiary(MARIA)
  await vault.saveQuestions(old.session, [{ id: 'q', title: 'Как спах?', type: 'number' }])
  await vault.wipeDiary()
  const { session } = await vault.createDiary(MARIA)
  assert.deepEqual(await vault.loadQuestions(session), { questions: null, damaged: false })
  await assert.rejects(vault.saveQuestions(old.session, []), vault.DiaryChangedError)
  // Въпроси, шифровани с друг ключ, се съобщават като повредени
  const other = { ...old.session, diaryId: session.diaryId }
  await vault.saveQuestions(other, [])
  assert.deepEqual(await vault.loadQuestions(session), { questions: null, damaged: true })
})

test('„Изтрий всички записи“ пази заключването и въпросите, а стар прозорец не може да трие', async () => {
  const old = await vault.createDiary(MARIA)
  await vault.wipeDiary()
  const { session } = await vault.createDiary(MARIA)
  const questions = [{ id: 'q', title: 'Как спах?', type: 'number' }]
  await vault.saveQuestions(session, questions)
  const entry = await vault.saveEntry(session, ENTRY)
  await putRaw({ id: 'повреден', iv: new Uint8Array(12), data: new ArrayBuffer(32) })
  await assert.rejects(vault.deleteAllEntries(old.session), vault.DiaryChangedError)
  assert.deepEqual((await vault.loadEntries(session)).entries, [entry])
  await vault.deleteAllEntries(session)
  assert.deepEqual(await vault.loadEntries(session), { entries: [], damaged: [] })
  assert.deepEqual(await vault.loadQuestions(session), { questions, damaged: false })
  assert.ok(await vault.unlock(await vault.readLock(), MARIA.secret))
})

test('триене само на повредените: здравите остават', async () => {
  const { session } = await vault.createDiary(MARIA)
  const good = await vault.saveEntry(session, ENTRY)
  await putRaw({ id: 'broken', iv: new Uint8Array(12), data: new Uint8Array(40).buffer })
  const { damaged } = await vault.loadEntries(session)
  assert.deepEqual(damaged, ['broken'])
  await vault.deleteEntries(session, damaged)
  assert.deepEqual(await vault.loadEntries(session), { entries: [good], damaged: [] })
})
