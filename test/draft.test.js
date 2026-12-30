import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addQuestionTo, applyQuestions, createSaver, dayBefore, DEFAULT_QUESTIONS, isEmpty, isFilled, isListed, kindMark, isRecord, isUnfinished, makePrivate, missingFrom,
  newEntry as entryWith, parseAmount, today, upgradeEntry, upgradeQuestion,
} from '../docs/draft.js'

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

const newEntry = (date) => entryWith(date, DEFAULT_QUESTIONS)
const answered = (entry, index, change) => ({
  ...entry, answers: entry.answers.map((answer, i) => (i === index ? { ...answer, ...change } : answer)),
})
const typed = (entry, text) => answered(entry, 0, { text })
const brief = (entry) => entry.answers.map(({ title, text, value }) => [title, text ?? value])

test('датата е по часовника на телефона, не по Гринуич', () => {
  assert.equal(today(new Date(2026, 0, 5, 0, 30)), '2026-01-05')
})

test('предният ден минава през месец, година, 29 февруари и смяна на часа', () => {
  assert.equal(dayBefore('2027-01-01'), '2026-12-31')
  assert.equal(dayBefore('2028-03-01'), '2028-02-29')
  assert.equal(dayBefore('2026-03-30'), '2026-03-29')
  assert.equal(dayBefore('2026-10-26'), '2026-10-25')
})

test('произволно число: какво е число и какво не е', () => {
  const good = { '7,5': '7.5', '7.5': '7.5', ' -3 ': '-3', '−3': '-3', '+4': '4', '7,': '7', ',5': '0.5', '-0': '0', '007': '7',
    '12 500': '12500', '1 000 000,25': '1000000.25', '7,50': '7.50', ['9'.repeat(500)]: '9'.repeat(500) }
  for (const [text, value] of Object.entries(good)) assert.equal(parseAmount(text), value, text)
  for (const text of ['', '-', ',', '82 кг', '7 5', '1.200,5', '1e5', '5-3', 'седем', '--5']) assert.equal(parseAmount(text), null, text)
  for (const text of ['-', '12 5', '1 0', ',']) assert.ok(isUnfinished(text), text)
  for (const text of ['82 кг', 'а', '1.200,5']) assert.ok(!isUnfinished(text), text)
  const entry = entryWith('2026-01-05', [{ id: 'kg', title: 'Тегло?', type: 'amount' }])
  assert.ok(isEmpty(entry))
  entry.answers[0].value = '0'
  assert.ok(!isEmpty(entry))
})

test('само напълно празният запис е празен', () => {
  const entry = newEntry('2026-01-05')
  assert.ok(isEmpty(entry))
  assert.ok(!isEmpty(typed(entry, 'а')))
  assert.ok(!isEmpty(answered(entry, 2, { value: 1 })))
  assert.ok(!isEmpty(answered(entry, 1, { private: true })))
})

test('при бързо писане последното написано е записано', async () => {
  const store = fakeStore()
  const saver = createSaver(store.save)
  const entry = newEntry('2026-01-05')
  saver.put({}, typed(entry, 'Р'))
  saver.put({}, typed(entry, 'Ра'))
  await saver.put({}, typed(entry, 'Разходка'))
  assert.equal(store.writes.at(-1).answers[0].text, 'Разходка')
  assert.deepEqual(saver.unsaved(), [])
  await saver.put({}, typed(entry, 'Разходка с Иван'))
  assert.equal(store.writes.at(-1).answers[0].text, 'Разходка с Иван')
})

test('неуспешно записаният текст не се губи и се записва при следващия опит', async () => {
  const store = fakeStore()
  const saver = createSaver(store.save)
  store.broken = true
  await assert.rejects(saver.put({}, typed(newEntry('2026-01-05'), 'Разходка')))
  assert.equal(saver.unsaved()[0].answers[0].text, 'Разходка')
  store.broken = false
  await saver.flush()
  assert.equal(store.writes[0].answers[0].text, 'Разходка')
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

test('запис отпреди сменяемите въпроси се отваря с всичко в него', () => {
  const old = {
    id: 'стар', date: '2026-01-05',
    gave: { text: 'Разходка', private: false },
    took: { text: 'Дълго събрание', private: true },
    mood: { value: 7, private: false },
  }
  const entry = upgradeEntry(old)
  assert.deepEqual(entry, {
    id: 'стар', date: '2026-01-05',
    answers: [
      { question: 'gave', title: 'Какво ми даде сили днес?', type: 'text', text: 'Разходка', private: false },
      { question: 'took', title: 'Какво ми ги отне?', type: 'text', text: 'Дълго събрание', private: true },
      { question: 'mood', title: 'Настроение от 1 до 10?', type: 'score', value: 7, items: [], private: false },
    ],
  })
  assert.deepEqual(upgradeEntry(entry), entry)
})

test('смяна на въпроси днес: отговореното остава, без отговор се сменя', () => {
  const [gave, took, mood] = DEFAULT_QUESTIONS
  const entry = typed(newEntry('2026-01-05'), 'Разходката')
  const questions = [
    mood,
    { ...gave, title: 'Какво ме зареди днес?' },
    { ...took, title: 'Какво ме умори днес?' },
  ]
  const next = applyQuestions(entry, questions)
  assert.deepEqual(brief(next), [
    ['Настроение от 1 до 10?', null],
    ['Какво ми даде сили днес?', 'Разходката'],
    ['Какво ме зареди днес?', ''],
    ['Какво ме умори днес?', ''],
  ])
  assert.deepEqual(applyQuestions(next, questions), next, 'повторно отваряне не променя нищо')
  assert.deepEqual(brief(applyQuestions(next, [])), [['Какво ми даде сили днес?', 'Разходката']])
  assert.deepEqual(brief(applyQuestions(next, DEFAULT_QUESTIONS)), brief(entry), 'връщане на стария текст')
})

test('смененият въпрос остава „Лично“, ако преди е бил', () => {
  const [gave] = DEFAULT_QUESTIONS
  const entry = answered(newEntry('2026-01-05'), 0, { private: true })
  const next = applyQuestions(entry, [{ ...gave, title: 'Друг въпрос?' }])
  assert.deepEqual(next.answers.map((answer) => answer.private), [true])
})

test('списък с оценки: празен не се записва, попълненият остава при смяна на въпроса', () => {
  const list = { id: 'неща', title: 'Какво правих днес?', type: 'score' }
  const entry = entryWith('2026-01-05', [list])
  assert.deepEqual(entry.answers[0].items, [])
  assert.ok(isEmpty(entry))

  const items = [{ text: 'среща с приятели', value: 5 }, { text: 'разходка в гората', value: null }]
  const filled = answered(entry, 0, { items })
  assert.ok(!isEmpty(filled))

  const renamed = applyQuestions(filled, [{ ...list, title: 'Друг въпрос?' }])
  assert.deepEqual(renamed.answers.map(({ title, items: rows }) => [title, rows]), [
    ['Какво правих днес?', items],
    ['Друг въпрос?', []],
  ])
  assert.deepEqual(applyQuestions(filled, []).answers, filled.answers, 'махнатият остава с отговора си')
})

test('ред от списъка е попълнен и само с оценка', () => {
  assert.ok(!isFilled({ text: '', value: null }))
  assert.ok(isFilled({ text: '', value: 1 }))
  assert.ok(isFilled({ text: 'а', value: null }))
})


test('триене на всичко: чакащото не се записва после, а при неуспех се връща', async () => {
  const store = fakeStore()
  const saver = createSaver(store.save)
  const first = newEntry('2026-01-05')
  const second = newEntry('2026-01-06')
  saver.put({}, typed(first, 'едно'))
  saver.put({}, typed(second, 'две'))
  const restore = await saver.dropAll()
  assert.deepEqual(store.writes, [])
  assert.deepEqual(saver.unsaved(), [])
  restore()
  await saver.flush()
  assert.deepEqual(store.writes.map((entry) => entry.id), [first.id, second.id])
})

test('„винаги лично“: всеки нов ден започва с включено ключе, а празният не се записва', () => {
  const questions = DEFAULT_QUESTIONS.map((question) => ({ ...question, private: question.id === 'took' }))
  const entry = entryWith('2026-02-03', questions)
  assert.deepEqual(entry.answers.map((answer) => answer.private), [false, true, false])
  assert.equal(isEmpty(entry, questions), true)
  // Изключено на ръка само за този ден: това вече е промяна и остава
  entry.answers[1].private = false
  assert.equal(isEmpty(entry, questions), false)
  assert.equal(applyQuestions(entry, questions).answers[1].private, false)
  assert.equal(entryWith('2026-02-04', questions).answers[1].private, true)
})

test('„винаги лично“ важи и за вече записания днес отговор, и за сменен въпрос', () => {
  const entry = newEntry('2026-02-03')
  entry.answers[1].text = 'Измислено'
  assert.equal(makePrivate(entry, 'took'), true)
  assert.deepEqual(entry.answers.map((answer) => answer.private), [false, true, false])
  assert.equal(makePrivate(entry, 'took'), false)
  const renamed = [{ id: 'gave', title: 'Нов текст?', type: 'text', private: true }]
  assert.equal(applyQuestions(newEntry('2026-02-03'), renamed).answers[0].private, true)
})

test('минал ден: предлагат се само въпросите, които ги няма, и добавеният не пипа списъка', () => {
  const entry = entryWith('2026-12-01', DEFAULT_QUESTIONS.slice(0, 1))
  const renamed = { ...DEFAULT_QUESTIONS[0], title: 'Кое ме зареди?' }
  assert.deepEqual(missingFrom(entry, [renamed, ...DEFAULT_QUESTIONS]).map(({ title }) => title),
    ['Кое ме зареди?', DEFAULT_QUESTIONS[1].title, DEFAULT_QUESTIONS[2].title])
  const questions = structuredClone(DEFAULT_QUESTIONS)
  addQuestionTo(entry, { id: 'once', title: 'Само днес', type: 'score' })
  addQuestionTo(entry, { ...questions[1], private: true })
  assert.deepEqual(entry.answers.map(({ question, private: mine }) => [question, mine]),
    [['gave', false], ['once', false], ['took', true]])
  assert.deepEqual(entry.answers[1].items, [])
  assert.deepEqual(questions, DEFAULT_QUESTIONS)
})

test('старите видове въпроси стават „оценка“; старите отговори минават без загуба', () => {
  const old = [{ id: 'm', title: 'Настроение?', type: 'number', private: true }, { id: 'l', title: 'Какво правих?', type: 'list' },
    { id: 't', title: 'Текст?', type: 'text' }, { id: 'kg', title: 'Тегло?', type: 'amount' }]
  const questions = old.map(upgradeQuestion)
  assert.deepEqual(questions.map(({ id, type }) => [id, type]), [['m', 'score'], ['l', 'score'], ['t', 'text'], ['kg', 'amount']])
  assert.equal(questions[0].private, true)
  const items = [{ text: 'разходка', value: 8 }]
  const answers = [
    { question: 'm', title: 'Настроение?', type: 'number', value: 7, private: true },
    { question: 'l', title: 'Какво правих?', type: 'list', items, private: false },
    { question: 'gone', title: 'Махнат?', type: 'number', value: 3, private: false },
  ]
  const entry = { id: 'x', date: '2026-12-30', answers }
  const before = structuredClone(entry)
  const upgraded = upgradeEntry(entry)
  assert.deepEqual(upgradeEntry(upgraded), upgraded)
  const next = applyQuestions(upgraded, questions)
  assert.deepEqual(next.answers, [
    { question: 'm', title: 'Настроение?', type: 'score', value: 7, items: [], private: true },
    { question: 'l', title: 'Какво правих?', type: 'score', value: null, items, private: false },
    { question: 't', title: 'Текст?', type: 'text', text: '', private: false },
    { question: 'kg', title: 'Тегло?', type: 'amount', value: null, private: false },
    { question: 'gone', title: 'Махнат?', type: 'score', value: 3, items: [], private: false },
  ])
  assert.deepEqual(entry, before)
  assert.deepEqual(applyQuestions(next, questions), next)
  // В стария ден същият въпрос вече го има и не се предлага пак
  assert.deepEqual(missingFrom(upgraded, questions).map(({ id }) => id), ['t', 'kg'])
})

test('оценка: стига голямата оценка или само едно нещо', () => {
  const entry = entryWith('2026-12-30', [{ id: 'm', title: 'Настроение?', type: 'score' }])
  assert.ok(isEmpty(entry))
  assert.ok(!isEmpty(answered(entry, 0, { value: 1 })))
  assert.ok(!isEmpty(answered(entry, 0, { items: [{ text: 'кафе', value: null }] })))
})

test('има отговор = има запис; отметка или изтрит текст не са', () => {
  const entry = newEntry('2026-12-30')
  assert.ok(!isRecord(entry))
  const ticked = answered(entry, 0, { private: true })
  assert.ok(!isRecord(ticked))
  assert.ok(!isEmpty(ticked), 'отметката пак се помни')
  assert.ok(isRecord(typed(ticked, 'а')))
  assert.ok(!isRecord(typed(ticked, '')))
  assert.ok(isRecord(answered(entry, 2, { value: 7 })))
  assert.ok(!isRecord({ ...entry, answers: [] }))
})

test('само интервали не са отговор', () => {
  const entry = newEntry('2026-12-30')
  assert.ok(!isRecord(typed(entry, ' \n ')))
  assert.ok(isRecord(typed(entry, ' а ')))
  assert.ok(!isFilled({ text: '  ', value: null }))
  assert.ok(isFilled({ text: '  ', value: 3 }))
  assert.ok(!isRecord(answered(entry, 2, { items: [{ text: ' ', value: null }] })))
})

test('еднакъв въпрос: същият текст и вид, без значение главни и малки букви', () => {
  const [{ title, type }] = DEFAULT_QUESTIONS
  assert.ok(isListed(DEFAULT_QUESTIONS, { title: ` ${title.toUpperCase()}  `, type }))
  assert.ok(!isListed(DEFAULT_QUESTIONS, { title, type: 'score' }))
  assert.ok(!isListed(DEFAULT_QUESTIONS, { title: 'Друг?', type }))
  const twins = [{ title: 'Настроение?', type: 'text' }, { title: 'настроение?', type: 'score' }, { title: 'Друг?', type: 'text' }]
  assert.deepEqual(twins.map((question) => kindMark(question, twins)), [' (текст)', ' (оценка)', ''])
})
