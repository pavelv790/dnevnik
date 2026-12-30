import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  chartFileName, chartsOf, exportOf, layout, monthPeriod, pointsIn, stepMonth, stepYear, tooBig, toPage,
} from '../docs/chart.js'

// Всичко тук е измислено
const MOOD = { id: 'mood', title: 'Настроение?', type: 'score' }
const WEIGHT = { id: 'kg', title: 'Тегло (кг)?', type: 'amount' }
const say = (question, value, hidden = false) =>
  ({ question: question.id, title: question.title, type: question.type, value, private: hidden })
const day = (date, ...answers) => ({ id: date, date, answers })
const values = (chart) => chart.points.map(({ text }) => text)

test('месеци и години: краища и преминаване', () => {
  assert.deepEqual(monthPeriod('2028-02'), { from: '2028-02-01', to: '2028-02-29' })
  assert.deepEqual(monthPeriod('2026-12'), { from: '2026-12-01', to: '2026-12-31' })
  assert.equal(stepMonth('2026-12', 1), '2027-01')
  assert.equal(stepMonth('2027-01', -1), '2026-12')
  assert.equal(stepYear('2026', 1), '2027')
})

test('по една графика за въпрос; празно, текст и списък не влизат', () => {
  const text = { question: 't', title: 'Т', type: 'text', text: '5', private: false }
  const list = { question: 'l', title: 'Л', type: 'score', value: null, items: [{ text: 'Гора', value: 9 }], private: false }
  const charts = chartsOf([day('2026-12-02', say(WEIGHT, '82.5'), say(MOOD, null), text, list), day('2026-12-01', say(WEIGHT, '-3'))],
    [MOOD, WEIGHT])
  // Въпрос само с неща няма точки; екранът показва без точки само сегашните въпроси
  const shown = charts.filter(({ listed, points }) => listed || points.length)
  assert.deepEqual(shown.map((chart) => [chart.title, values(chart)]), [['Настроение?', []], ['Тегло (кг)?', ['-3', '82,5']]])
})

test('преименуван, махнат и еднакъв въпрос', () => {
  const old = { ...MOOD, title: 'Как съм?' }
  const again = { ...WEIGHT, id: 'друго' }
  const gone = { id: 'gone', title: 'Сън?', type: 'score' }
  const entries = [day('2026-12-01', say(old, 3), say(again, '80')), day('2026-12-02', say(MOOD, 4), say(gone, 7)),
    day('2026-12-03', say({ ...WEIGHT, id: 'x', type: 'score' }, 5))]
  assert.deepEqual(chartsOf(entries, [MOOD, WEIGHT]).map((chart) => [chart.title, chart.type, values(chart), chart.listed]), [
    ['Настроение?', 'score', ['3', '4'], true], ['Тегло (кг)?', 'amount', ['80'], true],
    ['Сън?', 'score', ['7'], false], ['Тегло (кг)?', 'score', ['5'], false]])
  // Нов въпрос със стария текст на преименуван: двата сегашни остават отделно
  const reused = { id: 'new', title: 'Как съм?', type: 'score' }
  assert.deepEqual(chartsOf([...entries, day('2026-12-04', say(reused, 9))], [MOOD, reused]).slice(0, 2).map(values), [['3', '4'], ['9']])
})

test('ден без отговор прекъсва чертата; 1 до 10 не се нагажда', () => {
  const [chart] = chartsOf([1, 2, 4, 5, 9].map((n) => day(`2026-12-0${n}`, say(MOOD, 5))), [MOOD])
  const drawn = layout({ ...chart, period: monthPeriod('2026-12') }, 335)
  assert.deepEqual(drawn.lines.map((line) => line.length), [2, 2])
  assert.equal(drawn.dots.length, 5)
  assert.deepEqual([drawn.grid[0].label, drawn.grid.at(-1).label], ['1', '10'])
  // През смяната на часа и на годината дните пак са съседни
  const [edge] = chartsOf(['2026-10-24', '2026-10-25', '2026-10-26'].map((date) => day(date, say(MOOD, 5))), [MOOD])
  assert.equal(layout({ ...edge, period: null }, 335).lines[0].length, 3)
})

test('всякакви числа и периоди се чертаят вътре в полето', () => {
  const cases = [['5'], ['0'], ['-7.5', '3'], ['0.00001', '0.00002'], ['9007199254740992', '9007199254740994'],
    ['1' + '0'.repeat(299), '-1' + '0'.repeat(299)], ['1000000', '1000001'], ['0.' + '0'.repeat(400) + '1', '0']]
  for (const list of cases) {
    const [chart] = chartsOf(list.map((value, index) => day(`2026-12-0${index + 1}`, say(WEIGHT, value))), [WEIGHT])
    const drawn = layout({ ...chart, period: null }, 335)
    for (const { x, y } of drawn.dots) assert.ok(x > 0 && x < 335 && y >= 11.99 && y <= 234.01, `${list} ${x} ${y}`)
    assert.equal(new Set(drawn.grid.map(({ label }) => label)).size, drawn.grid.length, String(list))
    assert.ok(drawn.grid.length < 12)
  }
  for (const last of ['2026-01-02', '2026-04-20', '2026-12-31', '2028-05-05', '2036-01-01', '2126-01-01']) {
    const [chart] = chartsOf([day('2026-01-01', say(MOOD, 1)), day(last, say(MOOD, 10))], [MOOD])
    const { dates } = layout({ ...chart, period: null }, 335)
    assert.ok(dates.length >= 2, last)
    dates.slice(1).forEach(({ x }, index) => assert.ok(x - dates[index].x > 28, `${last} ${x - dates[index].x}`))
  }
  const huge = [{ date: '2026-12-01', value: Infinity }]
  assert.equal(layout({ type: 'amount', points: huge, period: null }, 335), null)
  assert.match(tooBig(huge), /твърде голямо/)
})

test('„Лично“ и следа от тях няма във файла', () => {
  const secret = { ...MOOD, title: 'ТАЙНА', private: true }
  const only = { id: 'only', title: 'СКРИТО', type: 'amount' }
  const entries = [day('2026-12-01', say(MOOD, 3)), day('2026-12-02', say(secret, 8, true), say(only, '777', true)), day('2026-12-03', say(MOOD, 4))]
  const charts = chartsOf(entries, [secret, only])
  assert.equal(charts[0].title, 'ТАЙНА')
  assert.equal(pointsIn(charts[0], null).filter((point) => point.exposed).length, 2)
  const open = exportOf(charts, null)
  assert.deepEqual(open.map((chart) => [chart.title, values(chart)]), [['Настроение?', ['3', '4']]])
  const page = toPage(open)
  assert.doesNotMatch(page, /ТАЙНА|СКРИТО|777|лично|2 декември/i)
  assert.doesNotMatch(page, /class="line" d=/)
  const all = toPage(exportOf(charts, null, true))
  assert.match(all, /ТАЙНА \(с лични числа\)/)
  assert.match(all, /777/)
})

test('текстът на въпроса не може да развали страницата; името е от дните', () => {
  const odd = { ...MOOD, title: '<img src=x onerror="1">&' }
  const charts = exportOf(chartsOf([day('2026-12-05', say(odd, 3))], [odd]), monthPeriod('2026-12'))
  assert.doesNotMatch(toPage(charts), /<img|onerror="/)
  assert.equal(chartFileName(charts, 'png'), 'Графика дневник 2026.12.01 до 2026.12.31.png')
  assert.deepEqual(exportOf(charts, monthPeriod('2027-01')), [])
})

test('нещата под оценката не се чертаят', () => {
  const NOW = MOOD
  const items = [{ text: 'Гора', value: 9 }]
  const entries = [day('2026-12-01', say(MOOD, 3)), day('2026-12-02', { ...say(NOW, 5), items }), day('2026-12-03', { ...say(NOW, null), items })]
  assert.deepEqual(chartsOf(entries, [NOW]).map((chart) => [chart.type, values(chart)]), [['score', ['3', '5']]])
  assert.equal(layout({ ...chartsOf(entries, [NOW])[0], period: null }, 335).lines[0].length, 2)
})

test('лично само с неща, без число: новият текст на въпроса не излиза във файла', () => {
  const NOW = { id: 'mood', title: 'ТАЙНА?', type: 'score' }
  const entries = [day('2026-12-01', { ...say({ ...NOW, title: 'Настроение?' }, 5), items: [] }),
    day('2026-12-02', { ...say(NOW, null, true), items: [{ text: 'нещо', value: 2 }] })]
  assert.deepEqual(exportOf(chartsOf(entries, [NOW]), null).map(({ title }) => title), ['Настроение?'])
})

test('еднакъв текст, различен вид: видът се пише във файла, освен ако издава личен въпрос', () => {
  const NUMBER = { id: 'mood2', title: 'Настроение?', type: 'amount' }
  const titles = (hidden, withPrivate, pick = (charts) => charts) => {
    const charts = chartsOf([day('2026-12-01', say(MOOD, 3), say(NUMBER, '40', hidden))], [MOOD, NUMBER])
    return exportOf(charts, null, withPrivate, pick(charts)).map(({ title }) => title)
  }
  assert.deepEqual(titles(false, false), ['Настроение? (оценка)', 'Настроение? (число)'])
  assert.deepEqual(titles(false, false, (charts) => [charts[1]]), ['Настроение? (число)'], 'и в отделната картинка')
  assert.deepEqual(titles(true, false), ['Настроение?'])
  assert.deepEqual(titles(true, true), ['Настроение? (оценка)', 'Настроение? (число) (с лични числа)'])
})
