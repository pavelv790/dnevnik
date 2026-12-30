import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  BackupError, compare, copyReminder, fileName, hasNothing, isNothingNew, makeBackup, newChoice, planRestore, readBackup,
} from '../docs/backup.js'
import { DEFAULT_QUESTIONS, newEntry } from '../docs/draft.js'
import * as vault from '../docs/vault.js'

// Всичко тук е измислено
const LIST = { id: 'list', title: 'Какво правих?', type: 'score' }
const QUESTIONS = [...DEFAULT_QUESTIONS, LIST]
function entryOf(date, said, isPrivate = false) {
  const entry = newEntry(date, QUESTIONS)
  Object.assign(entry.answers[0], { text: said, private: isPrivate })
  entry.answers[2].value = 7
  entry.answers[3].items = [{ text: 'Гора', value: 9 }, { text: 'Без оценка', value: null }]
  return entry
}
const phoneOf = (entries, questions = QUESTIONS, untouched = false) => ({ entries, blank: [], questions, untouched })
const roundTrip = (data) => readBackup(makeBackup(data))
const plan = (diff, choice, phone, day = '2026-12-30') => planRestore(diff, choice, phone, day)

test('копието пази всичко, и „Лично“, и списъците', () => {
  const entries = [entryOf('2026-12-27', 'Разходка "в" гората\n— нов ред', true), entryOf('2026-12-28', 'Иван')]
  const backup = roundTrip({ entries, questions: QUESTIONS })
  assert.deepEqual(backup.entries, entries)
  assert.deepEqual(backup.questions, QUESTIONS)
  assert.equal(backup.badEntries + backup.badQuestions, 0)
  assert.equal(fileName(undefined, new Date(2026, 11, 30, 9, 5)), 'Backup дневник 2026.12.30.json')
})

test('произволното число минава през копието; копие от стария вид се чете', () => {
  const amount = { id: 'kg', title: 'Тегло?', type: 'amount' }
  const entry = newEntry('2026-12-27', [amount])
  entry.answers[0].value = '-12345678901234567890.05'
  const phone = phoneOf([entry], [amount])
  const backup = roundTrip(phone)
  assert.deepEqual([backup.entries, backup.questions], [[entry], [amount]])
  assert.ok(isNothingNew(compare(backup, phone)))
  const other = structuredClone(entry)
  other.answers[0].value = '7.5'
  assert.equal(compare(backup, phoneOf([other], [amount])).different.length, 1)
  for (const value of ['82 кг', '7,5', '', 7]) {
    const bad = structuredClone(entry)
    bad.answers[0].value = value
    assert.equal(roundTrip(phoneOf([bad])).badEntries, 1, String(value))
  }
  const old = makeBackup(phoneOf([entryOf('2026-12-27', 'Иван')])).replace('"format": 3', '"format": 1')
  assert.equal(readBackup(old).entries.length, 1)
})

test('чужд, развален или прекъснат файл се отказва', () => {
  const whole = makeBackup({ entries: [entryOf('2026-12-27', 'Иван')], questions: QUESTIONS })
  for (const text of ['', 'здравей', 'null', '[]', '{}', '{"entries":[]}', whole.slice(0, -20),
    whole.replace('"format": 3', '"format": 4'), whole.replace('"app": "dnevnik"', '"app": "друго"')]) {
    assert.throws(() => readBackup(text), BackupError, text.slice(0, 20))
  }
  assert.equal(readBackup(`\uFEFF${whole}`).entries.length, 1)
})

test('неразбираем запис се брои, а здравите остават', () => {
  const good = entryOf('2026-12-27', 'Иван')
  const bad = [null, { ...good, date: '2026-02-31' }, { ...good, answers: null },
    { ...good, answers: [{ ...good.answers[2], value: 11 }] }, { ...good, answers: [{ ...good.answers[0], type: 'constructor' }] }]
  const backup = readBackup(JSON.stringify({ app: 'dnevnik', format: 1, entries: [...bad, good], questions: [{ id: 'x' }, LIST] }))
  assert.deepEqual(backup.entries, [good])
  assert.equal(backup.badEntries, bad.length)
  assert.deepEqual(backup.questions, [LIST])
  assert.equal(backup.badQuestions, 1)
})

test('същото копие върху същия дневник: няма нищо ново', () => {
  const entries = [entryOf('2026-12-27', 'Иван'), entryOf('2026-12-28', 'Мария')]
  const phone = phoneOf(entries)
  const diff = compare(roundTrip(phone), phone)
  assert.ok(isNothingNew(diff))
  assert.deepEqual(plan(diff, newChoice(), phone), { entries: [], questions: null, added: 0, changed: 0 })
  // Само празни въпроси в повече не правят деня различен
  const wider = structuredClone(entries)
  wider[0].answers.push({ question: 'new', title: 'Нов', type: 'text', text: '', private: false })
  assert.ok(isNothingNew(compare(roundTrip(phone), phoneOf(wider))))
})

test('липсващ ден се добавя с ново id и не пада върху преместен запис', () => {
  const old = entryOf('2026-12-27', 'Иван')
  const phone = phoneOf([{ ...structuredClone(old), date: '2026-12-28' }])
  const diff = compare(roundTrip(phoneOf([old])), phone)
  assert.equal(diff.missing.length, 1)
  const { entries, added } = plan(diff, newChoice(), phone)
  assert.equal(added, 1)
  assert.equal(entries[0].date, '2026-12-27')
  assert.notEqual(entries[0].id, old.id)
  const choice = newChoice()
  choice.skipped.add(0)
  assert.equal(plan(diff, choice, phone).entries.length, 0)
})

test('различен ден: остава от телефона, а при избор текстът от копието влиза в същия запис', () => {
  const now = entryOf('2026-12-27', 'Разходка. Обади се Иван.')
  const old = { ...entryOf('2026-12-27', 'Разходка') }
  const phone = phoneOf([now])
  const diff = compare(roundTrip(phoneOf([old])), phone)
  assert.equal(diff.different.length, 1)
  assert.equal(plan(diff, newChoice(), phone).entries.length, 0)
  const choice = newChoice()
  choice.fromCopy.add(0)
  const { entries, changed } = plan(diff, choice, phone)
  assert.equal(changed, 1)
  assert.equal(entries[0].id, now.id)
  assert.equal(entries[0].answers[0].text, 'Разходка')
})

test('два записа за един ден в копието: никой не се губи', () => {
  const phone = phoneOf([entryOf('2026-12-27', 'А')])
  const diff = compare(roundTrip(phoneOf([entryOf('2026-12-27', 'Б'), entryOf('2026-12-27', 'В')])), phone)
  assert.equal(diff.different.length, 1)
  assert.equal(diff.missing.length, 1)
})

test('въпросите се избират поотделно', () => {
  const phone = phoneOf([], [
    { ...DEFAULT_QUESTIONS[0], title: 'Какво ме зареди?' }, DEFAULT_QUESTIONS[1], { id: 'n', title: 'Какво научих?', type: 'text' }])
  const thanks = { id: 't', title: 'За какво съм благодарна?', type: 'text', private: true }
  const diff = compare(roundTrip({ entries: [], questions: [thanks, ...DEFAULT_QUESTIONS] }), phone)
  const titles = (choice) => plan(diff, choice, phone).questions?.map(({ title }) => title)
  assert.deepEqual(titles(newChoice()),
    ['Какво ме зареди?', 'Какво ми ги отне?', 'Какво научих?', 'За какво съм благодарна?', 'Настроение от 1 до 10?'])
  const choice = newChoice()
  choice.versions.set('phone:gave', 'copy')
  choice.dropped.add('phone:n').add('copy:3')
  assert.deepEqual(titles(choice), ['Какво ми даде сили днес?', 'Какво ми ги отне?', 'За какво съм благодарна?'])
  // Само телефонът има повече: копието не носи нищо ново
  assert.equal(compare(roundTrip({ entries: [], questions: [DEFAULT_QUESTIONS[1]] }), phone).questions, null)
})

test('нов телефон: всичко от копието, в реда от копието', () => {
  const questions = [LIST, { ...DEFAULT_QUESTIONS[2], private: true }, DEFAULT_QUESTIONS[0], DEFAULT_QUESTIONS[1]]
  const entries = [entryOf('2026-12-27', 'Иван')]
  const phone = phoneOf([], structuredClone(DEFAULT_QUESTIONS), true)
  const result = plan(compare(roundTrip({ entries, questions }), phone), newChoice(), phone)
  assert.deepEqual(result.questions, questions)
  assert.equal(result.added, 1)
})

test('въпрос, станал „винаги лично“, важи и за днешния запис', () => {
  const mine = entryOf('2026-12-30', 'Иван')
  const phone = phoneOf([mine])
  const diff = compare(roundTrip({ entries: [], questions: QUESTIONS.map((q) => ({ ...q, private: q.id === 'gave' })) }), phone)
  const choice = newChoice()
  choice.versions.set('phone:gave', 'copy')
  const { entries } = plan(diff, choice, phone)
  assert.equal(entries[0].answers[0].private, true)
  assert.equal(mine.answers[0].private, false)
})

test('напомняне след 7 дни, не по-рано и не без записи', () => {
  assert.equal(copyReminder('2026-12-24', true, '2026-12-30'), null)
  assert.equal(copyReminder('2026-12-24', true, '2026-12-31'), '2026-12-24')
  assert.equal(copyReminder(null, true, '2026-12-31'), '')
  assert.equal(copyReminder(null, false, '2026-12-31'), null)
})

test('записването е всичко или нищо и пази заключването', async () => {
  const { lock, session } = await vault.createDiary({ kind: 'pin', secret: '0427', question: '', answer: '' })
  const mine = await vault.saveEntry(session, entryOf('2026-12-28', 'Мария'))
  // Вторият запис не може да се запише: и първият не бива да остане, нито въпросите
  await assert.rejects(vault.restore(session, {
    entries: [entryOf('2026-12-27', 'Иван'), { ...entryOf('2026-12-26', 'Х'), id: null }], questions: [LIST] }))
  assert.deepEqual(await vault.loadEntries(session), { entries: [mine], damaged: [] })
  assert.equal((await vault.loadQuestions(session)).questions, null)

  const added = entryOf('2026-12-27', 'Иван')
  await vault.restore(session, { entries: [added], questions: [LIST] })
  assert.equal((await vault.loadEntries(session)).entries.length, 2)
  assert.deepEqual((await vault.loadQuestions(session)).questions, [LIST])
  assert.deepEqual(await vault.readLock(), lock)

  assert.equal(await vault.loadCopyDate(session), null)
  await vault.saveCopyDate(session, '2026-12-30')
  assert.equal(await vault.loadCopyDate(session), '2026-12-30')
  await vault.wipeDiary()
  await assert.rejects(vault.restore(session, { entries: [added], questions: null }), vault.DiaryChangedError)
})

test('копие отпреди сливането: чете се, а същите отговори не са разлика', () => {
  const answer = (id, title, type, rest) => ({ question: id, title, type, ...rest, private: false })
  const items = [{ text: 'Гора', value: 9 }]
  const day = (...answers) => ({ id: 'd', date: '2026-12-27', answers })
  const before = day(answer('m', 'Как съм?', 'number', { value: 7 }), answer('l', 'Неща?', 'list', { items }))
  const after = day(answer('m', 'Как съм?', 'score', { value: 7, items: [] }), answer('l', 'Неща?', 'score', { value: null, items }))
  const file = JSON.stringify({ app: 'dnevnik', format: 2, created: '2026-12-27T20:00:00.000Z', damaged: 0, entries: [before],
    questions: [{ id: 'm', title: 'Как съм?', type: 'number' }, { id: 'l', title: 'Неща?', type: 'list', private: true }] })
  const backup = readBackup(file)
  assert.deepEqual([backup.entries, backup.badEntries, backup.badQuestions], [[after], 0, 0])
  const questions = [{ id: 'm', title: 'Как съм?', type: 'score' }, { id: 'l', title: 'Неща?', type: 'score', private: true }]
  assert.deepEqual(backup.questions, questions)
  assert.ok(isNothingNew(compare(backup, phoneOf([after], questions))))
  // Истинските разлики се виждат: друго число, друго нещо или добавена голяма оценка
  for (const change of [(e) => { e.answers[0].value = 6 }, (e) => { e.answers[1].items[0].value = 8 }, (e) => { e.answers[1].value = 5 }]) {
    const other = structuredClone(after)
    change(other)
    assert.equal(compare(backup, phoneOf([other], questions)).different.length, 1)
  }
  const both = day(answer('m', 'Как съм?', 'score', { value: 7, items }))
  assert.deepEqual(roundTrip(phoneOf([both], questions)).entries, [both])
  for (const bad of [{ value: 11, items: [] }, { value: 7 }, { value: 7, items: [{ text: 1, value: 2 }] }]) {
    assert.equal(roundTrip(phoneOf([day(answer('m', 'Как съм?', 'score', bad))])).badEntries, 1)
  }
})

test('ден само с отметки „Лично“: копието се възстановява, а „винаги лично“ важи и за него', () => {
  const marked = { ...newEntry('2026-12-29', QUESTIONS) }
  marked.answers[0].private = true
  const phone = { ...phoneOf([]), blank: [marked] }
  const copy = entryOf('2026-12-29', 'Измислено')
  const always = QUESTIONS.map((question) => (question.id === 'took' ? { ...question, private: true } : question))
  const diff = compare(roundTrip({ entries: [copy], questions: always }), phone)
  assert.equal(diff.missing.length, 1)
  const choice = newChoice()
  choice.versions.set(diff.questions.find(({ copy: other }) => other?.id === 'took').key, 'copy')
  const result = plan(diff, choice, phone)
  assert.equal(result.added, 1)
  const row = result.entries.find(({ id }) => id === marked.id)
  assert.deepEqual([row.answers[0].private, row.answers[1].private], [true, true])
  assert.equal(marked.answers[1].private, false, 'данните от телефона не се пипат преди записването')
})

test('старо копие с празни дни: те не са записи и не са повредени', () => {
  const blank = newEntry('2026-12-28', QUESTIONS)
  blank.answers[0].private = true
  const backup = roundTrip({ entries: [blank, entryOf('2026-12-29', 'Измислено')], questions: QUESTIONS })
  assert.deepEqual([backup.entries.map(({ date }) => date), backup.badEntries], [['2026-12-29'], 0])
})

test('празно копие: само без записи и с първоначалните въпроси', () => {
  const questions = structuredClone(DEFAULT_QUESTIONS)
  assert.ok(hasNothing({ entries: [], questions }))
  assert.ok(hasNothing({ entries: [], questions: [] }))
  assert.ok(!hasNothing({ entries: [entryOf('2026-12-30', 'Измислено')], questions }))
  assert.ok(!hasNothing({ entries: [], questions: QUESTIONS }))
  assert.ok(!hasNothing({ entries: [], questions: [...questions].reverse() }), 'и редът е твой')
  questions[0].private = true
  assert.ok(!hasNothing({ entries: [], questions }))
})
