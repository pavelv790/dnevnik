// Вечерният запис, докато се пише: какво съдържа и как се пази, без да се губи.

// „2026-12-30“ -> „2026.12.30“, за имената на файловете
export const dotted = (date) => date.replaceAll('-', '.')

export function today(now = new Date()) {
  const two = (number) => String(number).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

export function dayBefore(date) {
  const day = new Date(`${date}T12:00`)
  day.setDate(day.getDate() - 1)
  return today(day)
}

// „2026-12-30“ -> „30.12.2026“, за полетата с календар
export const numericDate = (date) => date.split('-').reverse().join('.')

export const asDate = (date) => new Date(`${date}T12:00`)
const DAY = { day: 'numeric', month: 'long', year: 'numeric' }
export const dayName = (date) =>
  new Intl.DateTimeFormat('bg-BG', { weekday: 'long', ...DAY }).format(asDate(date))
// Датата без деня от седмицата: „3 януари 2027 г.“
export const shortDay = (date) => new Intl.DateTimeFormat('bg-BG', DAY).format(asDate(date))

// Въпросите, докато не са сменени. type: 'text' = текст, 'amount' = произволно число,
// 'score' = оценка от 1 до 10 и по желание неща, всяко с оценка от 1 до 10 или без.
// Старите видове 'number' (само оценка) и 'list' (само неща) стават 'score' още при четенето.
// private: true = винаги „Лично“: всеки нов отговор започва с включено ключе
export const DEFAULT_QUESTIONS = [
  { id: 'gave', title: 'Какво ми даде сили днес?', type: 'text' },
  { id: 'took', title: 'Какво ми ги отне?', type: 'text' },
  { id: 'mood', title: 'Настроение от 1 до 10?', type: 'score' },
]

const kindOf = ({ type }) => (type === 'number' || type === 'list' ? 'score' : type)
export const upgradeQuestion = (question) => ({ ...question, type: kindOf(question) })
const upgradeAnswer = (answer) => {
  if (kindOf(answer) === answer.type) return answer
  const { value = null, items = [], private: isPrivate, ...rest } = answer
  return { ...rest, type: 'score', value, items, private: isPrivate }
}

// Произволно число. Пази се като текст („-7.5“), за да няма граница за големината и точността.
export const isAmount = (value) => typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value)

// Написаното като число за пазене; null = не е число. Приема „7,5“, „7.5“, „−3“ и „12 500“.
export function parseAmount(text) {
  const found = text.trim().match(/^([-−–+]?)\s*(\d{1,3}(?:\s\d{3})+|\d*)(?:[.,](\d*))?$/)
  if (!found) return null
  const [, sign, whole, part = ''] = found
  if (!whole && !part) return null
  const value = (whole.replace(/\s/g, '').replace(/^0+(?=\d)/, '') || '0') + (part && `.${part}`)
  return sign && sign !== '+' && /[1-9]/.test(value) ? `-${value}` : value
}

// Още не е число, но може да стане, ако се допише: „-“ или „12 5“ на път към „12 500“
export const isUnfinished = (text) => /^[-−–+]?\s*(\d{1,3}(\s\d{3})*\s\d{0,2})?[.,]?$/.test(text.trimStart())

export const showAmount = (value) => value.replace('.', ',')

export const isNumeric = ({ type }) => type === 'score' || type === 'amount'
// Има число за показване; оценка само с неща няма
export const hasNumber = (answer) => isNumeric(answer) && answer.value !== null
// Числото, както се показва
export const numberText = ({ type, value }) => (type === 'amount' ? showAmount(value) : String(value))

export const cleanTitle = (title) => title.trim().replace(/\s+/g, ' ')

// Същият въпрос вече е в списъка: същият текст (без значение главни и малки букви) и същият вид
export const isListed = (questions, { title, type }) => {
  const plain = (text) => cleanTitle(text).toLocaleLowerCase('bg')
  return questions.some((question) => question.type === type && plain(question.title) === plain(title))
}

// Видът в скоби, само ако друг въпрос в списъка е със същия текст; иначе двата не се различават
const KINDS = { text: 'текст', score: 'оценка', amount: 'число' }
export const kindMark = ({ title, type }, questions) =>
  (questions.some((other) => other.type !== type && isListed([other], { title, type: other.type })) ? ` (${KINDS[type]})` : '')

// Записът носи и текста на въпроса: по-късна смяна на въпросите не го засяга
const newAnswer = ({ id, title, type, private: always }, isPrivate = Boolean(always)) => ({
  question: id,
  title,
  type,
  ...(type === 'text' ? { text: '' } : { value: null, ...(type === 'score' ? { items: [] } : {}) }),
  private: isPrivate,
})

export const newEntry = (date, questions) => ({
  id: crypto.randomUUID(),
  date,
  answers: questions.map((question) => newAnswer(question)),
})

// Минал ден: кои от сегашните въпроси ги няма в него и могат да се добавят
export const missingFrom = ({ answers }, questions) => questions.filter((question) =>
  !answers.some((answer) => answer.title === question.title && answer.type === question.type))

// Въпрос само за един ден: сегашен или нов. Постоянният списък не се пипа.
export function addQuestionTo({ answers }, question) {
  const answer = newAnswer(question)
  answers.push(answer)
  return answer
}

// Нещо с оценка: ред, в който има поне едно от двете. Само интервали не са написано.
export const isFilled = ({ text, value }) => text.trim() !== '' || value !== null

export const isAnswered = (answer) => {
  if (answer.type === 'text') return answer.text.trim() !== ''
  return hasNumber(answer) || Boolean(answer.items?.some(isFilled))
}

// Има отговор = има запис. Ден без нито един отговор се помни (отметки, добавени въпроси),
// но не е запис: не се вижда и не се брои никъде.
export const isRecord = ({ answers }) => answers.some(isAnswered)

// Недокоснат нов ден: няма какво да се помни.
// Ключе „Лично“, което идва от въпроса, не е нещо написано; сменено на ръка е.
export const isEmpty = ({ answers }, questions = []) => {
  const always = new Set(questions.filter((question) => question.private).map(({ id }) => id))
  return !answers.some((answer) => isAnswered(answer) || answer.private !== always.has(answer.question))
}

// Въпросът е станал „винаги лично“: и вече записаният за деня отговор. Връща дали има промяна.
export function makePrivate({ answers }, id) {
  const open = answers.filter((answer) => answer.question === id && !answer.private)
  for (const answer of open) answer.private = true
  return open.length > 0
}

// Старите записи в сегашния вид, без загуба. В паметта на телефона се сменят чак при поправка.
// Отпреди сменяемите въпроси са { id, date, gave, took, mood }.
export function upgradeEntry(entry) {
  if (entry.answers) return { ...entry, answers: entry.answers.map(upgradeAnswer) }
  return {
    id: entry.id,
    date: entry.date,
    answers: DEFAULT_QUESTIONS.map(({ id, title, type }) =>
      ({ question: id, title, type, ...(type === 'score' ? { items: [] } : {}), ...entry[id] })),
  }
}

// Сегашните въпроси в започнат запис: отговореното винаги остава, при своя въпрос
export function applyQuestions(entry, questions) {
  const answers = []
  for (const question of questions) {
    const same = entry.answers.filter((answer) => answer.question === question.id)
    const current = same.find((answer) => answer.title === question.title)
    answers.push(
      ...same.filter((answer) => answer !== current && isAnswered(answer)),
      current ?? newAnswer(question, Boolean(question.private) || same.some((answer) => answer.private)))
  }
  const removed = entry.answers.filter((answer) =>
    isAnswered(answer) && !questions.some((question) => question.id === answer.question))
  return { ...entry, answers: [...answers, ...removed] }
}

// Пази записите един по един, винаги най-новото написано. Неуспелият остава тук до следващия опит.
export function createSaver(save) {
  const waiting = new Map()
  let running = null

  async function run() {
    try {
      await null
      while (waiting.size) {
        const [id, item] = waiting.entries().next().value
        await save(item.session, item.entry)
        if (waiting.get(id) === item) waiting.delete(id)
      }
    } finally {
      running = null
    }
  }

  const flush = () => (running ??= run())

  return {
    flush,
    put(session, entry) {
      // Копие: каквото се напише по-късно, идва със следващото put
      waiting.set(entry.id, { session, entry: structuredClone(entry) })
      return flush()
    },
    // Преди триене: чакащият запис не бива да се появи отново след него
    async drop(id) {
      waiting.delete(id)
      await running?.catch(() => {})
    },
    clear: () => waiting.clear(),
    // Преди триене на всичко. Връща как чакащите да се върнат, ако триенето не стане.
    async dropAll() {
      const kept = [...waiting]
      waiting.clear()
      await running?.catch(() => {})
      return () => {
        for (const [id, item] of kept) if (!waiting.has(id)) waiting.set(id, item)
      }
    },
    unsaved: () => [...waiting.values()].map((item) => item.entry),
  }
}
