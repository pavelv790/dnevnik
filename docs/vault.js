// Заключване и пазене. Всеки запис се шифрова със случаен ключ на дневника.
// Самият ключ стои в телефона само заключен: веднъж с паролата/ПИН-а и веднъж с тайния отговор.
const DB_NAME = 'dnevnik-db'
const DB_VERSION = 1
// Колко бавно се проверява един опит. Записва се до всеки ключ, за да може по-късно да се вдигне.
const ITERATIONS = 1_000_000

const encoder = new TextEncoder()
const decoder = new TextDecoder()
const randomBytes = (length) => crypto.getRandomValues(new Uint8Array(length))

let opening
function database() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('meta')
      request.result.createObjectStore('entries', { keyPath: 'id' })
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => { db.close(); opening = undefined }
      db.onclose = () => { opening = undefined }
      resolve(db)
    }
    request.onerror = () => { opening = undefined; reject(request.error) }
  })
  return opening
}

// Една транзакция: или се записва всичко, или нищо. work получава двете хранилища и abort(грешка).
async function transaction(mode, work) {
  const db = await database()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['meta', 'entries'], mode, { durability: 'strict' })
    let reason
    const abort = (error) => { reason = error; tx.abort() }
    const result = work(tx.objectStore('meta'), tx.objectStore('entries'), abort)
    tx.oncomplete = () => resolve(result?.result)
    tx.onabort = () => reject(reason ?? tx.error ?? new Error('Записът беше прекъснат'))
  })
}

export class DiaryChangedError extends Error {
  constructor() { super('Дневникът е сменен или изтрит от друг прозорец') }
}

// Пише само ако в телефона още е същият дневник (друг прозорец може да го е изтрил)
function writeIfSame(diaryId, write) {
  return transaction('readwrite', (meta, entries, abort) => {
    const current = meta.get('lock')
    current.onsuccess = () => {
      if (current.result?.diaryId !== diaryId) abort(new DiaryChangedError())
      else write(meta, entries)
    }
  })
}

export const normalizeAnswer = (text) =>
  text.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('bg')

async function wrappingKey(secret, salt, iterations) {
  const base = await crypto.subtle.importKey(
    'raw', encoder.encode(secret.normalize('NFC')), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

async function wrap(raw, secret) {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const key = await wrappingKey(secret, salt, ITERATIONS)
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, raw)
  return { salt, iv, iterations: ITERATIONS, data }
}

// Връща ключа на дневника или null, ако паролата/отговорът са грешни
async function unwrap(wrapped, secret) {
  const key = await wrappingKey(secret, wrapped.salt, wrapped.iterations)
  try {
    return await crypto.subtle.decrypt({ name: 'AES-GCM', iv: wrapped.iv }, key, wrapped.data)
  } catch (error) {
    if (error.name === 'OperationError') return null
    throw error
  }
}

async function session(lock, raw) {
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
  return { diaryId: lock.diaryId, key }
}

export const readLock = () => transaction('readonly', (meta) => meta.get('lock'))

// choice: { kind: 'pin' | 'password', secret, question, answer }; question '' = без таен въпрос
export async function createDiary(choice) {
  const raw = randomBytes(32)
  const lock = {
    diaryId: crypto.randomUUID(),
    kind: choice.kind,
    secret: await wrap(raw, choice.secret),
    question: choice.question,
    answer: choice.question ? await wrap(raw, normalizeAnswer(choice.answer)) : null,
  }
  await transaction('readwrite', (meta, entries, abort) => {
    // Никога върху съществуващ дневник: старите записи биха останали без ключ
    const oldLock = meta.count()
    const oldEntries = entries.count()
    oldEntries.onsuccess = () => {
      if (oldLock.result || oldEntries.result) abort(new DiaryChangedError())
      else meta.add(lock, 'lock')
    }
  })
  return { lock, session: await session(lock, raw) }
}

export async function unlock(lock, secret) {
  const raw = await unwrap(lock.secret, secret)
  return raw && session(lock, raw)
}

export const openWithSecret = (lock, secret) => unwrap(lock.secret, secret)
export const openWithAnswer = (lock, answer) => unwrap(lock.answer, normalizeAnswer(answer))

// raw идва от openWithSecret/openWithAnswer. Липсващ secret или answer = остава старият.
export async function changeLock(lock, raw, choice) {
  const next = { ...lock, question: choice.question }
  if (choice.secret !== undefined) {
    next.kind = choice.kind
    next.secret = await wrap(raw, choice.secret)
  }
  if (!choice.question) next.answer = null
  else if (choice.answer !== undefined) next.answer = await wrap(raw, normalizeAnswer(choice.answer))
  await writeIfSame(lock.diaryId, (meta) => meta.put(next, 'lock'))
  return { lock: next, session: await session(next, raw) }
}

export const wipeDiary = () => transaction('readwrite', (meta, entries) => {
  meta.clear()
  entries.clear()
})

const boundTo = (diaryId, id) => encoder.encode(`${diaryId}:${id}`)

async function seal({ diaryId, key }, id, value) {
  const iv = randomBytes(12)
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: boundTo(diaryId, id) },
    key, encoder.encode(JSON.stringify(value)))
  return { iv, data }
}

async function unseal({ diaryId, key }, id, { iv, data }) {
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: boundTo(diaryId, id) }, key, data)
  return JSON.parse(decoder.decode(plain))
}

// entry е обикновен обект; без id се създава нов запис. Датата също е вътре в шифъра.
export async function saveEntry(session, entry) {
  const saved = { ...entry, id: entry.id ?? crypto.randomUUID() }
  const sealed = await seal(session, saved.id, saved)
  await writeIfSame(session.diaryId, (meta, entries) => entries.put({ id: saved.id, ...sealed }))
  return saved
}

export const deleteEntries = ({ diaryId }, ids) =>
  writeIfSame(diaryId, (meta, entries) => { for (const id of ids) entries.delete(id) })
export const deleteEntry = (session, id) => deleteEntries(session, [id])

// Само записите, и повредените: заключването, тайният въпрос и въпросите остават
export const deleteAllEntries = ({ diaryId }) =>
  writeIfSame(diaryId, (meta, entries) => entries.clear())

// Повреден запис не се премълчава и не пречи на останалите: id-то му се връща в damaged
export async function loadEntries(session) {
  const rows = await transaction('readonly', (meta, entries) => entries.getAll())
  const result = { entries: [], damaged: [] }
  for (const row of rows) {
    try {
      result.entries.push(await unseal(session, row.id, row))
    } catch {
      result.damaged.push(row.id)
    }
  }
  return result
}

// Въпросите също са лични, затова и те се шифроват
export async function saveQuestions(session, questions) {
  const sealed = await seal(session, 'questions', questions)
  await writeIfSame(session.diaryId, (meta) => meta.put(sealed, 'questions'))
}

async function loadSealed(session, name) {
  const row = await transaction('readonly', (meta) => meta.get(name))
  if (!row) return { value: null, damaged: false }
  try {
    return { value: await unseal(session, name, row), damaged: false }
  } catch {
    return { value: null, damaged: true }
  }
}

// questions: null = още не са сменяни (или са повредени, тогава damaged е true)
export async function loadQuestions(session) {
  const { value, damaged } = await loadSealed(session, 'questions')
  return { questions: value, damaged }
}

// Кога е правено последното пълно копие: 'YYYY-MM-DD' или null
export const loadCopyDate = async (session) => (await loadSealed(session, 'copy')).value

export async function saveCopyDate(session, date) {
  const sealed = await seal(session, 'copy', date)
  await writeIfSame(session.diaryId, (meta) => meta.put(sealed, 'copy'))
}

// Възстановяване: или се записва всичко, или нищо. questions: null = въпросите остават.
export async function restore(session, { entries: chosen, questions }) {
  const rows = await Promise.all(chosen.map(async (entry) => ({ id: entry.id, ...await seal(session, entry.id, entry) })))
  const sealed = questions && await seal(session, 'questions', questions)
  await writeIfSame(session.diaryId, (meta, entries) => {
    for (const row of rows) entries.put(row)
    if (sealed) meta.put(sealed, 'questions')
  })
}
