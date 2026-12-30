import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_QUESTIONS, newEntry } from '../docs/draft.js'
import { exposedIn, FORMATS, inPeriod, lastWeek, makeFile, privateIn, selectDays } from '../docs/send.js'

// Всичко тук е измислено
const QUESTIONS = [...DEFAULT_QUESTIONS, { id: 'list', title: 'Какво правих?', type: 'score' }]
function entryOf(date, { gave = '', took = '', hidden = false, mood = null, items = [] }) {
  const entry = newEntry(date, QUESTIONS)
  entry.answers[0].text = gave
  Object.assign(entry.answers[1], { text: took, private: hidden })
  entry.answers[2].value = mood
  entry.answers[3].items = items
  return entry
}
const ENTRIES = [
  entryOf('2026-12-30', { gave: 'Разходка <с> "Мария" & Иван\nвтори ред', took: 'ТАЙНА-1', hidden: true, mood: 7 }),
  entryOf('2026-12-24', { took: 'ТАЙНА-2', hidden: true }),
  entryOf('2026-12-23', { gave: 'Книга', items: [{ text: 'Гора', value: 9 }, { text: 'Кафе', value: null }, { text: '', value: 3 }] }),
  entryOf('2026-12-31', { gave: 'Утре' }),
]
const contents = async (days) => Object.fromEntries(await Promise.all(Object.keys(FORMATS)
  .map(async (format) => [format, await makeFile(days, format).text()])))

test('последните 7 дни са с днешния, и през смяна на годината', () => {
  assert.deepEqual(lastWeek('2026-12-30'), { from: '2026-12-24', to: '2026-12-30' })
  assert.deepEqual(lastWeek('2027-01-03'), { from: '2026-12-28', to: '2027-01-03' })
})

test('периодът включва двата края и подрежда дните; всичко е без граници', () => {
  const dates = (period) => inPeriod(ENTRIES, period).map(({ date }) => date)
  assert.deepEqual(dates(lastWeek('2026-12-30')), ['2026-12-24', '2026-12-30'])
  assert.deepEqual(dates(null), ['2026-12-23', '2026-12-24', '2026-12-30', '2026-12-31'])
  assert.deepEqual(dates({ from: '2026-12-25', to: '2026-12-29' }), [])
})

test('„Само за мен“ и следа от тях няма в нито един вид файл', async () => {
  const days = selectDays(inPeriod(ENTRIES, null))
  // Денят, в който има само „Само за мен“, го няма изобщо
  assert.deepEqual(days.map(({ date }) => date), ['2026-12-23', '2026-12-30', '2026-12-31'])
  for (const [format, content] of Object.entries(await contents(days))) {
    assert.doesNotMatch(content, /ТАЙНА|само за мен|Какво ми ги отне|24 декември/i, format)
    assert.match(content, /Книга/, format)
  }
})

test('влиза само отбелязаното „Само за мен“ и е означено', async () => {
  const hidden = privateIn(inPeriod(ENTRIES, null))
  assert.deepEqual(hidden.map(({ answer }) => answer.text), ['ТАЙНА-2', 'ТАЙНА-1'])
  const days = selectDays(inPeriod(ENTRIES, null), new Set([hidden[0].answer]))
  for (const [format, content] of Object.entries(await contents(days))) {
    assert.match(content, /ТАЙНА-2/, format)
    assert.match(content, /Какво ми ги отне\? \(само за мен\)/, format)
    assert.doesNotMatch(content, /ТАЙНА-1/, format)
  }
})

test('произволното число излиза със запетая', () => {
  const entry = newEntry('2026-12-21', [{ id: 'kg', title: 'Тегло?', type: 'amount' }])
  entry.answers[0].value = '-7.5'
  assert.deepEqual(selectDays([entry])[0].answers, [{ title: 'Тегло?', items: [], lines: ['-7,5'] }])
})

test('празните въпроси не влизат; ден без отговори също', () => {
  const days = selectDays([entryOf('2026-12-20', {}), entryOf('2026-12-21', { mood: 5 })])
  assert.deepEqual(days, [{
    date: '2026-12-21', answers: [{ title: 'Настроение от 1 до 10?', items: [], lines: ['5'] }],
  }])
})

test('стар неотбелязан отговор на въпрос, който вече е „винаги Само за мен“', () => {
  const questions = QUESTIONS.map((question) => ({ ...question, private: question.id !== 'mood' }))
  assert.deepEqual(exposedIn(ENTRIES.slice(0, 2), questions).map(({ question }) => question), ['gave'])
  assert.deepEqual(exposedIn(ENTRIES, QUESTIONS), [])
})

test('обикновеният текст: дати, редове и списък', async () => {
  const { text } = await contents(selectDays(inPeriod(ENTRIES, { from: '2026-12-23', to: '2026-12-30' })))
  assert.match(text, /Дневник\n23 декември 2026[^\n]* – 30 декември 2026/)
  assert.match(text, /=== сряда, 23 декември 2026[^\n]* ===\n\nКакво ми даде сили днес\?\nКнига/)
  assert.match(text, /Какво правих\?\n- Гора · 9\n- Кафе\n- 3\n/)
  assert.match(text, /<с> "Мария" & Иван\nвтори ред/)
})

test('написаното не може да развали уеб страницата и Word файла', async () => {
  const days = selectDays([entryOf('2026-12-30', { gave: '<script>&"\u0001\u000Bкрай\nред\tтаб' })])
  const { html, word } = await contents(days)
  assert.match(html, /<p>&lt;script&gt;&amp;&quot;край\nред\tтаб<\/p>/)
  assert.match(word, /&lt;script&gt;&amp;&quot;край<\/w:t><w:br\/><w:t xml:space="preserve">ред<\/w:t><w:tab\/>/)
})

test('името на файла е от дните в него', () => {
  const nameOf = (entries, format) => makeFile(selectDays(inPeriod(entries, null)), format).name
  assert.equal(nameOf(ENTRIES, 'word'), 'Дневник 2026.12.23 до 2026.12.31.docx')
  assert.equal(nameOf(ENTRIES.slice(0, 1), 'html'), 'Дневник 2026.12.30.html')
  assert.equal(nameOf(ENTRIES.slice(0, 1), 'text'), 'Дневник 2026.12.30.txt')
})

test('оценка с неща: първо голямата оценка, после нещата; личната я няма изцяло', async () => {
  const answer = (rest) => ({ question: 'm', title: 'Настроение?', type: 'score', value: 7, items: [{ text: 'разходка', value: 8 }], private: false, ...rest })
  const { text, html, word } = await contents(selectDays([{ date: '2026-12-30', answers: [answer(), answer({ title: 'Неща?', value: null })] }]))
  assert.ok(text.includes('Настроение?\n7\n- разходка · 8'))
  assert.ok(text.includes('Неща?\n- разходка · 8'))
  assert.ok(html.includes('<p>7</p>\n<ul><li>разходка · 8</li></ul>'))
  assert.ok(word.indexOf('>7<') < word.indexOf('• разходка · 8'))
  assert.deepEqual(selectDays([{ date: '2026-12-30', answers: [answer({ private: true })] }]), [])
})
