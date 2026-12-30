// Графика: кои числа са в една графика, кое излиза във файл и как се чертае. Тук нищо не се записва.
import { dotted, hasNumber, isAnswered, isNumeric, kindMark, numberText, shortDay } from './draft.js'
import { escaped } from './send.js'

// Поредният номер на деня, без часове и смяна на часа
function dayNumber(date) {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(0).setUTCFullYear(year, month - 1, day) / 86_400_000
}
const pad = (number, length = 2) => String(number).padStart(length, '0')

// month: „2026-12“; year: „2026“
export function monthPeriod(month) {
  const [year, number] = month.split('-').map(Number)
  const last = new Date(new Date(0).setUTCFullYear(year, number, 0)).getUTCDate()
  return { from: `${month}-01`, to: `${month}-${pad(last)}` }
}
export const yearPeriod = (year) => ({ from: `${year}-01-01`, to: `${year}-12-31` })
export function stepMonth(month, step) {
  const [year, number] = month.split('-').map(Number)
  const index = year * 12 + number - 1 + step
  return `${pad(Math.floor(index / 12), 4)}-${pad(index % 12 + 1)}`
}
export const stepYear = (year, step) => pad(Number(year) + step, 4)

// Една графика за всеки въпрос с число: { title, type, listed, private, points }.
// Първо са сегашните въпроси, по реда им, после махнатите, които имат числа.
// Нещата под оценката не се чертаят.
// Преименуван въпрос (същото id) и въпроси с еднакъв текст и вид са в една графика.
export function chartsOf(entries, questions) {
  const groups = new Map()
  const always = new Set(questions.filter((question) => question.private).map(({ id }) => id))
  const groupOf = (type, id, listed) => {
    const key = `${type}|${id}`
    if (!groups.has(key)) groups.set(key, { title: '', type, listed, private: always.has(id), titles: new Set(), points: [] })
    return groups.get(key)
  }
  for (const { id, title, type } of questions.filter(isNumeric)) {
    const group = groupOf(type, id, true)
    group.title = title
    group.titles.add(title)
  }
  const byDate = (a, b) => a.date.localeCompare(b.date)
  for (const { date, answers } of [...entries].sort(byDate)) {
    for (const answer of answers) {
      if (!isNumeric(answer) || !isAnswered(answer)) continue
      const group = groupOf(answer.type, answer.question, false)
      if (!group.listed) group.title = answer.title
      group.titles.add(answer.title)
      if (!hasNumber(answer)) {
        // Само неща, без число: ако са „Лично“, текстът на въпроса пак не бива да излезе
        group.private ||= answer.private
        continue
      }
      group.points.push({
        date,
        value: Number(answer.value),
        text: numberText(answer),
        title: answer.title,
        private: answer.private,
        // Въпросът сега е винаги „Лично“, а този стар отговор не е отбелязан
        exposed: !answer.private && always.has(answer.question),
      })
    }
  }
  const charts = []
  for (const group of [...groups.values()].sort((a, b) => b.listed - a.listed)) {
    const same = charts.find((other) => other.type === group.type && other.title === group.title)
      ?? (group.listed ? null : charts.find((other) => other.type === group.type && other.titles.has(group.title)))
    if (!same) {
      charts.push(group)
      continue
    }
    same.private ||= group.private
    for (const title of group.titles) same.titles.add(title)
    same.points = [...same.points, ...group.points].sort(byDate)
  }
  return charts
}

// period: { from, to } включително; null = всичко
export const pointsIn = ({ points }, period) =>
  points.filter(({ date }) => !period || (date >= period.from && date <= period.to))

// ЕДИНСТВЕНОТО място, което решава кои числа излизат от дневника. Картинката и файлът се правят само
// от резултата. Без „Лично“ във файла няма следа от тях, нито от текста на такъв въпрос.
// only: кои от графиките влизат във файла. Видът се пише до еднакъв текст само ако и другата графика
// може да излезе в този вид: иначе самият надпис би издал, че има още един, личен въпрос.
export function exportOf(charts, period, withPrivate = false, only = charts) {
  const ready = charts.map((chart) => {
    const points = pointsIn(chart, period).filter((point) => withPrivate || !point.private)
    const hidesTitle = !withPrivate && (chart.private || chart.points.some((point) => point.private))
      && !points.some(({ title }) => title === chart.title)
    return { chart, points, type: chart.type, title: hidesTitle ? points.at(-1)?.title : chart.title }
  }).filter(({ points }) => points.length)
  return ready.filter(({ chart }) => only.includes(chart)).map(({ points, type, title }) => ({
    title: `${title}${kindMark({ title, type }, ready)}${points.some((point) => point.private) ? ' (с лични числа)' : ''}`,
    type,
    period,
    points,
  }))
}

// Толкова големи числа компютърът не може да начертае; в записа остават непокътнати
const isDrawable = ({ value }) => Math.abs(value) <= 1e300
export function tooBig(points) {
  const count = points.filter((point) => !isDrawable(point)).length
  if (!count) return ''
  return count === 1 ? '1 число е твърде голямо, за да се начертае.' : `${count} числа са твърде големи, за да се начертаят.`
}

const LETTER = 7 // приблизителна ширина на знак при размер 12
const ROOM = 44 // място за една дата по хоризонталата

// Стъпка 1, 2 или 5 по степен на 10
function niceStep(raw) {
  const power = 10 ** Math.floor(Math.log10(raw))
  return ([1, 2, 5].find((times) => times * power >= raw) ?? 10) * power
}

function valueLabels(ticks) {
  const plain = { maximumFractionDigits: 6, useGrouping: true }
  const ways = [
    plain,
    { notation: 'compact', maximumSignificantDigits: 4 },
    { notation: 'scientific', maximumSignificantDigits: 4 },
    { maximumFractionDigits: 20 },
  ].map((way) => ticks.map((value) => new Intl.NumberFormat('bg-BG', way).format(value)))
  const clear = ways.filter((labels) => new Set(labels).size === ticks.length)
  return clear.find((labels) => labels.every((label) => label.length <= 9)) ?? clear.at(-1) ?? ways.at(-1)
}

// „От 1 до 10“ е винаги от 1 до 10; произволното число се нагажда
function valueScale(type, values) {
  if (type === 'score') {
    const ticks = Array.from({ length: 10 }, (_, index) => index + 1)
    return { low: 1, high: 10, ticks, labels: ticks.map(String) }
  }
  let low = values[0]
  let high = low
  for (const value of values) {
    low = Math.min(low, value)
    high = Math.max(high, value)
  }
  const size = Math.max(Math.abs(low), Math.abs(high))
  if (high - low <= Math.max(size * 1e-12, 1e-300)) {
    const around = Math.max(size * 0.1, 1)
    low -= around
    high += around
  }
  const step = niceStep((high - low) / 4)
  const first = Math.floor(low / step)
  const count = Math.max(1, Math.ceil(high / step) - first)
  const ticks = Array.from({ length: count + 1 }, (_, index) => Number(((first + index) * step).toPrecision(15)) + 0)
  return { low: ticks[0], high: ticks.at(-1), ticks, labels: valueLabels(ticks) }
}

const MONTHS = ['яну', 'фев', 'март', 'апр', 'май', 'юни', 'юли', 'авг', 'септ', 'окт', 'ное', 'дек']

// Дните с надпис отдолу: дати, после месеци, после години, според това колко се събират
function dateTicks(from, to, width) {
  const start = dayNumber(from)
  const end = dayNumber(to)
  for (const step of [1, 2, 5, 7, 14]) {
    if ((Math.floor((end - start) / step) + 1) * ROOM > width) continue
    const ticks = []
    for (let day = start; day <= end; day += step) {
      const date = new Date(day * 86_400_000)
      ticks.push({ day, label: `${date.getUTCDate()}.${pad(date.getUTCMonth() + 1)}` })
    }
    return ticks
  }
  const [firstYear, firstMonth] = from.split('-').map(Number)
  const months = (end - start) / 30.44
  let step = [1, 2, 3, 6].find((size) => (months / size + 1) * ROOM <= width)
  for (let size = 12; !step; size = niceStep(size / 12 * 1.01) * 12) {
    if ((months / size + 1) * ROOM <= width) step = size
  }
  const ticks = []
  for (let index = Math.ceil((firstYear * 12 + firstMonth - 1) / step) * step; ; index += step) {
    const year = Math.floor(index / 12)
    const day = dayNumber(`${year}-${index % 12 + 1}-1`)
    if (day > end) return ticks
    if (day >= start) ticks.push({ day, label: index % 12 ? MONTHS[index % 12] : String(year) })
  }
}

// Готовата графика като прости фигури, еднакви за екрана, за уеб страницата и за картинката.
// null = няма какво да се начертае.
export function layout({ type, points, period }, width, height = 260) {
  const drawn = points.filter(isDrawable)
  if (!drawn.length) return null
  const { from, to } = period ?? { from: drawn[0].date, to: drawn.at(-1).date }
  const scale = valueScale(type, drawn.map(({ value }) => value))
  const left = Math.max(...scale.labels.map((label) => label.length)) * LETTER + 10
  const right = width - 18
  const top = 12
  const bottom = height - 26
  const start = dayNumber(from)
  const span = dayNumber(to) - start
  // 8 точки въздух, за да не ляга първата точка върху надписите
  const xOf = (day) => (span ? left + 8 + (day - start) / span * (right - left - 8) : (left + right) / 2)
  // Делено поотделно, за да не прелее при огромни числа
  const share = (value) => value / (scale.high - scale.low) - scale.low / (scale.high - scale.low)
  const yOf = (value) => bottom - share(value) * (bottom - top)

  const dots = drawn.map((point) => ({ x: xOf(dayNumber(point.date)), y: yOf(point.value), day: dayNumber(point.date), point }))
  // Ден без отговор прекъсва чертата
  const lines = []
  for (const [index, dot] of dots.entries()) {
    if (index && dot.day - dots[index - 1].day <= 1) lines.at(-1).push(dot)
    else lines.push([dot])
  }
  const gap = span ? (right - left - 8) / span : width
  return {
    width,
    height,
    grid: scale.ticks.map((value, index) => ({ y: yOf(value), left, right, label: scale.labels[index] })),
    dates: dateTicks(from, to, right - left).map(({ day, label }) => ({ x: xOf(day), y: bottom, label })),
    lines: lines.filter((line) => line.length > 1),
    dots,
    radius: Math.min(4, Math.max(1.5, gap * 0.45)),
  }
}

const n = (number) => Number(number.toFixed(2))

// about: описание за четеца на екрана
export function toSvg(chart, about) {
  return `<svg xmlns="http://www.w3.org/2000/svg" class="chart" viewBox="0 0 ${chart.width} ${chart.height}" role="img" aria-label="${escaped(about)}">${
    chart.grid.map(({ y, left, right, label }) =>
      `<path class="grid" d="M${left} ${n(y)}H${right}"/><text x="${left - 8}" y="${n(y + 4)}" text-anchor="end">${escaped(label)}</text>`).join('')}${
    chart.dates.map(({ x, y, label }) => `<text x="${n(x)}" y="${y + 20}" text-anchor="middle">${label}</text>`).join('')}${
    chart.lines.map((line) => `<path class="line" d="M${line.map(({ x, y }) => `${n(x)} ${n(y)}`).join('L')}"/>`).join('')}${
    chart.dots.map(({ x, y, point }) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(chart.radius)}"><title>${
      escaped(`${shortDay(point.date)}: ${point.text}`)}</title></circle>`).join('')}</svg>`
}

const PAPER = '#f5f6f7'
const INK = '#24303a'
const MUTED = '#5f6b75'
const ACCENT = '#2f4858'
const GRID = '#d9dde1'
const FAMILY = 'system-ui, sans-serif'

const span = (points, period, show, between) =>
  [...new Set([period?.from ?? points[0].date, period?.to ?? points.at(-1).date])].map(show).join(between)
const spanOf = ({ points, period }) => span(points, period, shortDay, ' – ')

// Дълъг въпрос минава на следващия ред; дума, по-дълга от реда, се пренася
function wrapped(ink, text, width) {
  const lines = ['']
  for (const word of text.split(' ')) {
    const longer = lines.at(-1) ? `${lines.at(-1)} ${word}` : word
    if (ink.measureText(longer).width <= width) {
      lines[lines.length - 1] = longer
      continue
    }
    if (lines.at(-1)) lines.push('')
    for (const letter of word) {
      if (lines.at(-1) && ink.measureText(lines.at(-1) + letter).width > width) lines.push('')
      lines[lines.length - 1] += letter
    }
  }
  return lines
}

// Картинката на една графика (от exportOf). canvas = празно платно; връща Blob или null.
export function toPicture(picture, canvas) {
  const width = 420
  const edge = 16
  const sharp = 4
  const ink = canvas.getContext('2d')
  const titleFont = `600 18px ${FAMILY}`
  ink.font = titleFont
  const title = wrapped(ink, picture.title, width - 2 * edge)
  const chart = layout(picture, width - 2 * edge)
  const note = tooBig(picture.points)
  const head = edge + title.length * 24 + 26 + (note ? 20 : 0)
  canvas.width = width * sharp
  canvas.height = (head + chart.height + edge) * sharp
  ink.scale(sharp, sharp)
  ink.fillStyle = PAPER
  ink.fillRect(0, 0, width, head + chart.height + edge)

  ink.fillStyle = INK
  ink.font = titleFont
  title.forEach((line, index) => ink.fillText(line, edge, edge + 18 + index * 24))
  ink.fillStyle = MUTED
  ink.font = `14px ${FAMILY}`
  ink.fillText(spanOf(picture), edge, edge + title.length * 24 + 16)
  if (note) ink.fillText(note, edge, edge + title.length * 24 + 36)

  ink.translate(edge, head)
  ink.font = `12px ${FAMILY}`
  for (const { y, left, right, label } of chart.grid) {
    ink.strokeStyle = GRID
    ink.lineWidth = 1
    ink.beginPath()
    ink.moveTo(left, y)
    ink.lineTo(right, y)
    ink.stroke()
    ink.textAlign = 'right'
    ink.fillText(label, left - 8, y + 4)
  }
  ink.textAlign = 'center'
  for (const { x, y, label } of chart.dates) ink.fillText(label, x, y + 20)
  ink.strokeStyle = ink.fillStyle = ACCENT
  ink.lineWidth = 2
  ink.lineJoin = 'round'
  for (const line of chart.lines) {
    ink.beginPath()
    for (const { x, y } of line) ink.lineTo(x, y)
    ink.stroke()
  }
  for (const { x, y } of chart.dots) {
    ink.beginPath()
    ink.arc(x, y, chart.radius, 0, 2 * Math.PI)
    ink.fill()
  }
  return new Promise((resolve) => { canvas.toBlob(resolve, 'image/png') })
}

// Уеб страница с всички графики (от exportOf)
export function toPage(charts) {
  const body = charts.map((item) => {
    const chart = layout(item, 420)
    const note = tooBig(item.points)
    return `<h2>${escaped(item.title)}</h2>\n<p>${escaped(spanOf(item))}</p>\n${note && `<p>${note}</p>\n`}${
      chart ? toSvg(chart, item.title) : ''}`
  }).join('\n')
  return `<!doctype html>
<html lang="bg">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Дневник: графики</title>
<style>
:root { color-scheme: light dark; --bg: ${PAPER}; --text: ${INK}; --muted: ${MUTED}; --accent: ${ACCENT}; --grid: ${GRID}; }
@media (prefers-color-scheme: dark) { :root { --bg: #151b20; --text: #e8e6e1; --muted: #9aa5ae; --accent: #a9c7d8; --grid: #2f3a43; } }
body { max-width: 640px; margin: 0 auto; padding: 20px; background: var(--bg); color: var(--text); font: 18px/1.5 system-ui, sans-serif; overflow-wrap: anywhere; }
h2 { margin: 40px 0 0; font-size: 20px; }
p { margin: 0 0 8px; color: var(--muted); font-size: 16px; }
.chart { display: block; width: 100%; break-inside: avoid; }
.chart text { fill: var(--muted); font-size: 12px; }
.chart .grid { stroke: var(--grid); }
.chart .line { fill: none; stroke: var(--accent); stroke-width: 2; stroke-linejoin: round; }
.chart circle { fill: var(--accent); }
</style>
</head>
<body>
<h1>Графики</h1>
${body}
</body>
</html>
`
}

// Името показва дните на графиките във файла
export function chartFileName(charts, extension) {
  const from = charts.map(({ points, period }) => period?.from ?? points[0].date).sort()[0]
  const to = charts.map(({ points, period }) => period?.to ?? points.at(-1).date).sort().at(-1)
  return `${extension === 'png' ? 'Графика' : 'Графики'} дневник ${[...new Set([from, to])].map(dotted).join(' до ')}.${extension}`
}
