// Вечерният запис, докато се пише: какво съдържа и как се пази, без да се губи.

export function today(now = new Date()) {
  const two = (number) => String(number).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

export function dayBefore(date) {
  const day = new Date(`${date}T12:00`)
  day.setDate(day.getDate() - 1)
  return today(day)
}

export const asDate = (date) => new Date(`${date}T12:00`)
const DAY = { day: 'numeric', month: 'long', year: 'numeric' }
export const dayName = (date) =>
  new Intl.DateTimeFormat('bg-BG', { weekday: 'long', ...DAY }).format(asDate(date))
// Датата без деня от седмицата: „3 януари 2027 г.“
export const shortDay = (date) => new Intl.DateTimeFormat('bg-BG', DAY).format(asDate(date))

// Въпросите, докато не са сменени. type: 'text' = текст, 'number' = число от 1 до 10,
// 'list' = списък с оценки: неща, всяко с оценка от 1 до 10 или без.
// private: true = винаги „Само за мен“: всеки нов отговор започва с включено ключе
export const DEFAULT_QUESTIONS = [
  { id: 'gave', title: 'Какво ми даде сили днес?', type: 'text' },
  { id: 'took', title: 'Какво ми ги отне?', type: 'text' },
  { id: 'mood', title: 'Настроение от 1 до 10?', type: 'number' },
]

export const cleanTitle = (title) => title.trim().replace(/\s+/g, ' ')

// Записът носи и текста на въпроса: по-късна смяна на въпросите не го засяга
const newAnswer = ({ id, title, type, private: always }, isPrivate = Boolean(always)) => ({
  question: id,
  title,
  type,
  ...(type === 'number' ? { value: null } : type === 'list' ? { items: [] } : { text: '' }),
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

// Ред от списък с оценки, в който има нещо
export const isFilled = ({ text, value }) => text !== '' || value !== null

export const isAnswered = (answer) => {
  if (answer.type === 'number') return answer.value !== null
  if (answer.type === 'list') return answer.items.length > 0
  return answer.text !== ''
}

// Празен нов запис не се записва: ден без запис просто го няма.
// Ключе „Само за мен“, което идва от въпроса, не е нещо написано; сменено на ръка е.
export const isEmpty = ({ answers }, questions = []) => {
  const always = new Set(questions.filter((question) => question.private).map(({ id }) => id))
  return !answers.some((answer) => isAnswered(answer) || answer.private !== always.has(answer.question))
}

// Въпросът е станал „винаги само за мен“: и вече записаният за деня отговор. Връща дали има промяна.
export function makePrivate({ answers }, id) {
  const open = answers.filter((answer) => answer.question === id && !answer.private)
  for (const answer of open) answer.private = true
  return open.length > 0
}

// Записите отпреди сменяемите въпроси: { id, date, gave, took, mood }
export function upgradeEntry(entry) {
  if (entry.answers) return entry
  return {
    id: entry.id,
    date: entry.date,
    answers: DEFAULT_QUESTIONS.map(({ id, title, type }) => ({ question: id, title, type, ...entry[id] })),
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
