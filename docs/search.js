// Търсачката във „Всички дни“: къде в написаното се среща търсеното. Без екран и без записване.

const AROUND = 5 // думи преди и след намереното (решение на собственика)

// Търси се само в написаното: не в самите въпроси и не в числата
const writtenIn = (answer) => {
  if (answer.type === 'text') return [answer.text]
  if (answer.type === 'list') return answer.items.map((row) => row.text)
  return []
}

// Главни и малки букви нямат значение; част от дума намира. null = няма какво да се търси.
export function searchPattern(query) {
  const words = query.normalize().split(/\s+/).filter(Boolean)
  if (!words.length) return null
  const literal = words.map((word) => word.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'))
  return new RegExp(literal.join('\\s+'), 'giu')
}

const oneLine = (text) => text.replace(/\s+/g, ' ')

// split пази и интервалите: началото (или краят) на думата с намереното + по 2 части за всяка съседна дума
function excerpt(text, start, end) {
  const before = text.slice(0, start).split(/(\s+)/)
  const after = text.slice(end).split(/(\s+)/)
  const parts = 2 * AROUND + 1
  return {
    before: (before.length > parts ? '…' : '') + oneLine(before.slice(-parts).join('')),
    match: oneLine(text.slice(start, end)),
    after: oneLine(after.slice(0, parts).join('')) + (after.length > parts ? '…' : ''),
  }
}

// Всяко срещане в един запис, по реда на въпросите
export const findInEntry = ({ answers }, pattern) => answers.flatMap((answer) =>
  writtenIn(answer).flatMap((written) => {
    const text = written.normalize().trim()
    return [...text.matchAll(pattern)].map((found) => ({
      ...excerpt(text, found.index, found.index + found[0].length),
      private: answer.private,
    }))
  }))
