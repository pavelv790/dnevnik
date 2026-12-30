// Изпращане: кое влиза във файла и трите вида файл. Тук нищо не се изпраща и не се записва.
import { dayName, hasNumber, isAnswered, isFilled, numberText, shortDay, today } from './draft.js'

// Последните 7 дни, заедно с днешния
export function lastWeek(day = today()) {
  const from = new Date(`${day}T12:00`)
  from.setDate(from.getDate() - 6)
  return { from: today(from), to: day }
}

// period: { from, to } включително; null = всичко
export const inPeriod = (entries, period) => entries
  .filter(({ date }) => !period || (date >= period.from && date <= period.to))
  .sort((a, b) => a.date.localeCompare(b.date))

// Отговорите „Само за мен“ в тези дни: { date, answer }
export const privateIn = (entries) => entries.flatMap(({ date, answers }) => answers
  .filter((answer) => answer.private && isAnswered(answer))
  .map((answer) => ({ date, answer })))

// Въпросът сега е „винаги Само за мен“, но този стар отговор не е отбелязан и би тръгнал
export function exposedIn(entries, questions) {
  const always = new Set(questions.filter((question) => question.private).map(({ id }) => id))
  return entries.flatMap(({ answers }) => answers
    .filter((answer) => !answer.private && isAnswered(answer) && always.has(answer.question)))
}

// Отговорът: lines = текстът или числото, items = нещата с оценка под него
const partsOf = (answer) => ({
  lines: answer.type === 'text' ? [answer.text] : hasNumber(answer) ? [numberText(answer)] : [],
  items: (answer.items ?? []).filter(isFilled)
    .map(({ text, value }) => [text, value].filter((item) => item !== '' && item !== null).join(' · ')),
})
// Целият отговор като редове
export function linesOf(answer) {
  const { lines, items } = partsOf(answer)
  return [...lines, ...items]
}

// ЕДИНСТВЕНОТО място, което решава какво излиза от дневника. Файловете се правят само от резултата.
// chosen: Set с отбелязаните отговори „Само за мен“. За останалите във файла няма и следа.
export const selectDays = (entries, chosen = new Set()) => entries
  .map(({ date, answers }) => ({
    date,
    answers: answers
      .filter((answer) => isAnswered(answer) && (!answer.private || chosen.has(answer)))
      .map((answer) => ({
        title: answer.private ? `${answer.title} (само за мен)` : answer.title,
        ...partsOf(answer),
      })),
  }))
  .filter(({ answers }) => answers.length)

// Името и заглавието показват само дните, които наистина са във файла
const span = (days, show, between) =>
  [...new Set([days[0].date, days.at(-1).date])].map(show).join(between)
const titleOf = (days) => span(days, shortDay, ' – ')

function toText(days) {
  const parts = days.map(({ date, answers }) => [
    `=== ${dayName(date)} ===`,
    ...answers.map(({ title, lines, items }) =>
      [title, ...lines, ...items.map((item) => `- ${item}`)].join('\n')),
  ].join('\n\n'))
  // Знакът отпред казва на програмите, че буквите са на кирилица (UTF-8)
  return `\uFEFFДневник\n${titleOf(days)}\n\n${parts.join('\n\n\n')}\n`
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
// Управляващите знаци са забранени в XML: един такъв и Word отказва целия файл
export const escaped = (text) => text
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
  .replace(/[&<>"]/g, (sign) => ESCAPES[sign])

function toHtml(days) {
  const body = days.map(({ date, answers }) => `<h2>${escaped(dayName(date))}</h2>\n${
    answers.map(({ title, lines, items }) => [
      `<h3>${escaped(title)}</h3>`,
      ...lines.map((line) => `<p>${escaped(line)}</p>`),
      ...(items.length ? [`<ul>${items.map((item) => `<li>${escaped(item)}</li>`).join('')}</ul>`] : []),
    ].join('\n')).join('\n')}`).join('\n')
  return `<!doctype html>
<html lang="bg">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Дневник</title>
<style>
:root { color-scheme: light dark; }
body { max-width: 640px; margin: 0 auto; padding: 20px; font: 18px/1.5 system-ui, sans-serif; overflow-wrap: anywhere; }
h2 { margin: 40px 0 8px; padding-top: 16px; border-top: 1px solid; font-size: 22px; }
h3 { margin: 16px 0 4px; font-size: 18px; }
p { margin: 0; }
p, li { white-space: pre-wrap; }
ul { margin: 0; }
</style>
</head>
<body>
<h1>Дневник</h1>
<p>${escaped(titleOf(days))}</p>
${body}
</body>
</html>
`
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const WORD = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
const RELATIONS = 'http://schemas.openxmlformats.org/package/2006/relationships'
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml'

const wordText = (text) => escaped(text).split(/\r\n|\r|\n/)
  .map((line) => line.split('\t').map((part) => `<w:t xml:space="preserve">${part}</w:t>`).join('<w:tab/>'))
  .join('<w:br/>')
const paragraph = (text, style) =>
  `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r>${wordText(text)}</w:r></w:p>`

const wordStyle = (id, name, paragraphs, letters) => `<w:style w:type="paragraph" w:styleId="${id}">`
  + `<w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>`
  + `<w:pPr>${paragraphs}</w:pPr><w:rPr>${letters}</w:rPr></w:style>`

const STYLES = `${XML}<w:styles ${WORD}>`
  + '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/>'
  + '<w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="bg-BG"/></w:rPr></w:rPrDefault>'
  + '<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
  + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
  + wordStyle('Title', 'Title', '<w:spacing w:after="60"/>', '<w:b/><w:sz w:val="48"/><w:szCs w:val="48"/>')
  + wordStyle('Heading1', 'heading 1', '<w:keepNext/><w:spacing w:before="480" w:after="120"/><w:outlineLvl w:val="0"/>',
    '<w:b/><w:color w:val="2F4858"/><w:sz w:val="32"/><w:szCs w:val="32"/>')
  + wordStyle('Question', 'Question', '<w:keepNext/><w:spacing w:before="200" w:after="40"/>', '<w:b/>')
  + wordStyle('Item', 'Item', '<w:spacing w:after="40"/><w:ind w:left="284"/>', '')
  + '</w:styles>'

function toWord(days) {
  const body = [
    paragraph('Дневник', 'Title'),
    paragraph(titleOf(days)),
    ...days.flatMap(({ date, answers }) => [
      paragraph(dayName(date), 'Heading1'),
      ...answers.flatMap(({ title, lines, items }) => [
        paragraph(title, 'Question'),
        ...lines.map((line) => paragraph(line)),
        ...items.map((item) => paragraph(`• ${item}`, 'Item')),
      ]),
    ]),
  ].join('')
  return zip({
    '[Content_Types].xml': `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + `<Override PartName="/word/document.xml" ContentType="${TYPE}.document.main+xml"/>`
      + `<Override PartName="/word/styles.xml" ContentType="${TYPE}.styles+xml"/></Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="${RELATIONS}">`
      + `<Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `${XML}<Relationships xmlns="${RELATIONS}">`
      + `<Relationship Id="rId1" Type="${OFFICE}/styles" Target="styles.xml"/></Relationships>`,
    'word/styles.xml': STYLES,
    'word/document.xml': `${XML}<w:document ${WORD}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>`
      + '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/>'
      + '</w:sectPr></w:body></w:document>',
  })
}

const CRC = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? (value >>> 1) ^ 0xEDB88320 : value >>> 1
  return value
})
function crc32(bytes) {
  let value = 0xFFFFFFFF
  for (const byte of bytes) value = CRC[(value ^ byte) & 255] ^ (value >>> 8)
  return (value ^ 0xFFFFFFFF) >>> 0
}

// Word файлът е zip с няколко XML вътре; тук без компресия
function zip(files) {
  const parts = []
  const index = []
  let offset = 0
  let indexSize = 0
  for (const [path, content] of Object.entries(files)) {
    const name = new TextEncoder().encode(path)
    const data = new TextEncoder().encode(content)
    // Общото за двете описания: версия, флагове, без компресия, час, дата 1.1.1980, CRC, размери, дължини
    const about = new DataView(new ArrayBuffer(26))
    about.setUint16(0, 20, true)
    about.setUint16(8, 0x21, true)
    about.setUint32(10, crc32(data), true)
    about.setUint32(14, data.length, true)
    about.setUint32(18, data.length, true)
    about.setUint16(22, name.length, true)
    parts.push(Uint8Array.of(0x50, 0x4B, 3, 4), about, name, data)
    const place = new DataView(new ArrayBuffer(14))
    place.setUint32(10, offset, true)
    index.push(Uint8Array.of(0x50, 0x4B, 1, 2, 20, 0), about, place, name)
    offset += 30 + name.length + data.length
    indexSize += 46 + name.length
  }
  const end = new DataView(new ArrayBuffer(22))
  const count = Object.keys(files).length
  end.setUint32(0, 0x06054B50, true)
  end.setUint16(8, count, true)
  end.setUint16(10, count, true)
  end.setUint32(12, indexSize, true)
  end.setUint32(16, offset, true)
  return new Blob([...parts, ...index, end])
}

// direct: Chrome подава този вид направо на Viber или имейл; Word не може
export const FORMATS = {
  word: { extension: 'docx', type: `${TYPE}.document`, make: toWord, direct: false },
  html: { extension: 'html', type: 'text/html', make: toHtml, direct: true },
  text: { extension: 'txt', type: 'text/plain', make: toText, direct: true },
}

export function makeFile(days, format) {
  const { extension, type, make } = FORMATS[format]
  return new File([make(days)], `dnevnik-${span(days, (date) => date, '-do-')}.${extension}`, { type })
}
