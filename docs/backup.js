// Пълно копие: какво има във файла, как се проверява и какво би променило възстановяването.
// Тук нищо не се записва; записва само vault.restore.
import {
  DEFAULT_QUESTIONS, dotted, isAmount, isAnswered, isFilled, isRecord, makePrivate, today, upgradeEntry, upgradeQuestion,
} from './draft.js'

// 2: „произволно число“; 3: „оценка“ вместо „число от 1 до 10“ и „списък с оценки“. По-старите се четат.
const FORMAT = 3
export const REMIND_AFTER = 7 // дни (решение на собственика)

export class BackupError extends Error {}

export function fileName(prefix = 'Backup дневник', now = new Date()) {
  return `${prefix} ${dotted(today(now))}.json`
}

// Няма записи, а въпросите са първоначалните (или ги няма): файлът не би пазил нищо
export const hasNothing = ({ entries, questions }) => !entries.length && (!questions.length
  || (questions.length === DEFAULT_QUESTIONS.length && questions.every((question, index) =>
    question.type === DEFAULT_QUESTIONS[index].type && sameQuestion(question, DEFAULT_QUESTIONS[index]))))

// questions: null = не могат да се прочетат и ги няма в копието
export const makeBackup = ({ entries, questions, damaged = 0 }, now = new Date()) => JSON.stringify({
  app: 'dnevnik',
  format: FORMAT,
  created: now.toISOString(),
  damaged,
  questions,
  entries: [...entries].sort((a, b) => a.date.localeCompare(b.date)),
}, null, 2)

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
const isText = (value) => typeof value === 'string'
const isScore = (value) => value === null || (Number.isInteger(value) && value >= 1 && value <= 10)
const isPrivate = (value) => value === undefined || typeof value === 'boolean'
const isDate = (value) => isText(value) && /^\d{4}-\d\d-\d\d$/.test(value)
  && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value)

const isItems = (items) => Array.isArray(items)
  && items.every((row) => isObject(row) && isText(row.text) && isScore(row.value))
const VALUES = {
  text: ({ text }) => isText(text),
  score: ({ value, items }) => isScore(value) && isItems(items),
  number: ({ value }) => isScore(value),
  amount: ({ value }) => value === null || isAmount(value),
  list: ({ items }) => isItems(items),
}
const isKnown = ({ type }) => isText(type) && Object.hasOwn(VALUES, type)

const isAnswer = (answer) => isObject(answer) && isText(answer.question) && isText(answer.title)
  && isPrivate(answer.private) && isKnown(answer) && VALUES[answer.type](answer)
const isEntry = (entry) => isObject(entry) && isDate(entry.date)
  && Array.isArray(entry.answers) && entry.answers.every(isAnswer)
const isQuestion = (question) => isObject(question) && isText(question.id) && question.id !== ''
  && isText(question.title) && question.title.trim() !== '' && isPrivate(question.private) && isKnown(question)

// Чете файла. Неразбираемите записи и въпроси се броят, а не се премълчават.
export function readBackup(text) {
  let data
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new BackupError('Този файл не е резервно копие на дневника или е развален.')
  }
  if (!isObject(data) || data.app !== 'dnevnik' || !Number.isInteger(data.format)
    || !Array.isArray(data.entries)) {
    throw new BackupError('Този файл не е резервно копие на дневника или е развален.')
  }
  if (data.format > FORMAT) {
    throw new BackupError('Това резервно копие е от по-нова версия на дневника. Затвори дневника, отвори го пак и опитай отново.')
  }
  const listed = Array.isArray(data.questions) ? data.questions : []
  const readable = data.entries.filter(isEntry).map(upgradeEntry)
  // По-старите копия може да носят и дни без нито един отговор; те не са записи
  const entries = readable.filter(isRecord)
  const questions = listed.filter(isQuestion).map(upgradeQuestion)
  return {
    created: Number.isNaN(Date.parse(data.created)) ? null : new Date(data.created),
    entries,
    questions,
    badEntries: data.entries.length - readable.length,
    badQuestions: listed.length - questions.length + (data.questions === null || Array.isArray(data.questions) ? 0 : 1),
  }
}

// Само написаното: празен въпрос не прави два записа различни
const contentOf = ({ answers }) => JSON.stringify(answers.filter(isAnswered).map((answer) => JSON.stringify([
  answer.title, answer.type, answer.text ?? answer.value ?? null,
  (answer.items ?? []).filter(isFilled).map((row) => [row.text, row.value]),
  Boolean(answer.private),
])).sort())

const sameQuestion = (a, b) => a.title === b.title && Boolean(a.private) === Boolean(b.private)

// Един списък от телефона и от копието. Връща null, ако копието не носи нищо ново.
function compareQuestions(phone, copy, untouched) {
  const partner = new Map() // въпрос от копието -> същият въпрос в телефона
  const free = new Set(phone)
  const match = (same) => {
    for (const question of copy) {
      if (partner.has(question)) continue
      const found = [...free].find((other) => other.type === question.type && same(other, question))
      if (found) {
        partner.set(question, found)
        free.delete(found)
      }
    }
  }
  match((a, b) => a.id === b.id)
  match((a, b) => a.title === b.title)

  const fromCopy = copy.map((question, index) => ({
    key: partner.has(question) ? `phone:${partner.get(question).id}` : `copy:${index}`,
    phone: partner.get(question) ?? null,
    copy: question,
  }))
  if (!fromCopy.some((row) => !row.phone || !sameQuestion(row.phone, row.copy))) return null
  const row = (question) => fromCopy.find((other) => other.phone === question)
    ?? { key: `phone:${question.id}`, phone: question, copy: null }
  // Нов телефон с първоначалните въпроси: редът идва от копието
  return untouched
    ? [...fromCopy, ...phone.filter((question) => free.has(question)).map(row)]
    : [...phone.map(row), ...fromCopy.filter((other) => !other.phone)]
}

// phone: { entries, blank, questions, untouched } (blank = дните без нито един отговор, untouched = въпросите никога не са сменяни)
export function compare(backup, phone) {
  const missing = []
  const different = []
  const taken = new Set()
  backup.entries.forEach((entry, index) => {
    const sameDay = phone.entries.filter(({ date }) => date === entry.date)
    if (sameDay.some((other) => contentOf(other) === contentOf(entry))) return
    const free = sameDay.filter(({ id }) => !taken.has(id))
    const other = free.find(({ id }) => id === entry.id) ?? free[0]
    if (!other) return missing.push({ index, entry })
    taken.add(other.id)
    different.push({ index, entry, phone: other })
  })
  const byDate = (a, b) => b.entry.date.localeCompare(a.entry.date)
  return {
    missing: missing.sort(byDate),
    different: different.sort(byDate),
    questions: compareQuestions(phone.questions, backup.questions, phone.untouched),
    untouched: phone.untouched,
  }
}

export const isNothingNew = ({ missing, different, questions }) =>
  !missing.length && !different.length && !questions

// Изборът: без лични текстове, за да може да чака и докато дневникът е заключен
export const newChoice = () => ({ skipped: new Set(), fromCopy: new Set(), dropped: new Set(), versions: new Map() })
export const versionOf = (diff, choice, row) => choice.versions.get(row.key) ?? (diff.untouched ? 'copy' : 'phone')

// Какво точно ще се запише
export function planRestore(diff, choice, phone, day = today()) {
  const added = diff.missing.filter(({ index }) => !choice.skipped.has(index))
    // Винаги ново id: старото може вече да е на друг ден в телефона
    .map(({ entry }) => ({ ...structuredClone(entry), id: crypto.randomUUID() }))
  const changed = diff.different.filter(({ index }) => choice.fromCopy.has(index))
    .map(({ entry, phone: other }) => ({ ...structuredClone(entry), id: other.id }))
  const entries = [...added, ...changed]

  let questions = null
  if (diff.questions) {
    const ids = new Set(phone.questions.map(({ id }) => id))
    const list = diff.questions.filter(({ key }) => !choice.dropped.has(key)).map((row) => {
      if (row.phone && (!row.copy || versionOf(diff, choice, row) === 'phone')) return row.phone
      let id = row.phone?.id ?? row.copy.id
      if (!row.phone) {
        if (ids.has(id)) id = crypto.randomUUID()
        ids.add(id)
      }
      const { title, type } = row.copy
      return { id, title, type, ...(row.copy.private ? { private: true } : {}) }
    })
    const shape = (items) => JSON.stringify(items.map((item) => [item.id, item.title, item.type, Boolean(item.private)]))
    if (shape(list) !== shape(phone.questions)) questions = list
  }

  // Въпрос, станал „винаги лично“, важи и за днешния запис, и за дните без отговор, както в екрана „Въпроси“
  const stored = phone.entries.find(({ date }) => date === day)
  const current = entries.find(({ date }) => date === day) ?? (stored && structuredClone(stored))
  if (questions) {
    const turned = questions.filter((question) => question.private
      && !phone.questions.some((old) => old.id === question.id && old.private))
    for (const entry of [...(current ? [current] : []), ...structuredClone(phone.blank)]) {
      const touched = turned.filter(({ id }) => makePrivate(entry, id)).length > 0
      if (touched && !entries.includes(entry)) entries.push(entry)
    }
  }
  return { entries, questions, added: added.length, changed: changed.length }
}

// Време ли е за тихия ред: null = не, '' = още няма копие, иначе датата на последното
export function copyReminder(last, hasEntries, day = today()) {
  if (!hasEntries) return null
  if (!last) return ''
  return Math.round((Date.parse(day) - Date.parse(last)) / 86_400_000) >= REMIND_AFTER ? last : null
}
