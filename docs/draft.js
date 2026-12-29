// Вечерният запис, докато се пише: какво съдържа и как се пази, без да се губи.

export function today(now = new Date()) {
  const two = (number) => String(number).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

export const newEntry = (date) => ({
  id: crypto.randomUUID(),
  date,
  gave: { text: '', private: false },
  took: { text: '', private: false },
  mood: { value: null, private: false },
})

// Празен нов запис не се записва: ден без запис просто го няма
export const isEmpty = ({ gave, took, mood }) =>
  !gave.text && !took.text && mood.value === null &&
  !gave.private && !took.private && !mood.private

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
    unsaved: () => [...waiting.values()].map((item) => item.entry),
  }
}
