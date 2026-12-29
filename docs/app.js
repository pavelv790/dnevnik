import { createSaver, isEmpty, newEntry, today } from './draft.js'
import * as vault from './vault.js'

const main = document.querySelector('main')
const NAMES = {
  pin: { field: 'ПИН', fresh: 'Нов ПИН', current: 'Сегашен ПИН', forgot: 'Забравих ПИН-а', wrong: 'Грешен ПИН.' },
  password: { field: 'Парола', fresh: 'Нова парола', current: 'Сегашна парола', forgot: 'Забравих паролата', wrong: 'Грешна парола.' },
}

let lock // заключването, както е записано в телефона; undefined = още няма дневник
let locksOnLeave = false
let screen = 0 // расте при всяка смяна на екрана
let openDate = null // денят на отворения запис
let resume = null // къде да се върне след отключване
const saver = createSaver(vault.saveEntry)
const lockNow = document.getElementById('lock-now')
const HIDES_TEXT = CSS.supports('-webkit-text-security', 'disc')

class InputError extends Error {}

function showToday() {
  document.getElementById('today').textContent = new Intl.DateTimeFormat('bg-BG', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(new Date())
}

// Сменя екрана. Старият изчезва изцяло, заедно с всичко написано в него.
function show(name, { lockOnLeave = true, opened = false } = {}) {
  main.replaceChildren(document.getElementById(name).content.cloneNode(true))
  if (!HIDES_TEXT) for (const input of main.querySelectorAll('input.secret')) input.type = 'password'
  screen += 1
  openDate = null
  lockNow.hidden = !opened
  locksOnLeave = lockOnLeave
  scrollTo(0, 0)
}

const text = (name, value) => { main.querySelector(`[data-text="${name}"]`).textContent = value }
const onAction = (name, work) =>
  main.querySelector(`[data-action="${name}"]`).addEventListener('click', work)

function setNumeric(input, numeric) {
  if (numeric) input.inputMode = 'numeric'
  else input.removeAttribute('inputmode')
}

function revealToggle(form) {
  const secrets = [...form.querySelectorAll('input.secret')]
  form.elements.reveal.addEventListener('change', (event) => {
    for (const input of secrets) {
      if (HIDES_TEXT) input.classList.toggle('secret', !event.target.checked)
      else input.type = event.target.checked ? 'text' : 'password'
    }
  })
}

// Пита с прозорче; връща стойността на натиснатия бутон ('' = отказ)
function ask(name, title) {
  main.append(document.getElementById(name).content.cloneNode(true))
  const dialog = main.querySelector('dialog')
  if (title) dialog.querySelector('h2').textContent = title
  return new Promise((resolve) => {
    const done = (value) => {
      if (!dialog.isConnected) return
      dialog.remove()
      resolve(value)
    }
    dialog.addEventListener('click', (event) => {
      const button = event.target.closest('button')
      if (button) done(button.value)
    })
    // Бутонът „назад“ на телефона затваря прозорчето = отказ
    dialog.addEventListener('close', () => done(''))
    dialog.showModal()
  })
}

// work връща какво да се покаже след успех. Ако междувременно екранът е сменен
// (например дневникът се е заключил), резултатът не се показва.
function onSubmit(form, work) {
  const button = form.querySelector('button')
  const error = form.querySelector('.error')
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (button.disabled) return
    const label = button.textContent
    button.disabled = true
    button.textContent = 'Момент…'
    error.textContent = ''
    try {
      const next = await work()
      if (form.isConnected) next?.()
    } catch (problem) {
      if (problem instanceof vault.DiaryChangedError) return start()
      if (!(problem instanceof InputError)) console.error(problem)
      error.textContent = problem instanceof InputError
        ? problem.message
        : 'Нещо се обърка и нищо не е променено. Опитай пак.'
    } finally {
      button.disabled = false
      button.textContent = label
    }
  })
}

async function start() {
  try {
    lock = await vault.readLock()
  } catch (problem) {
    console.error(problem)
    show('failed', { lockOnLeave: false })
    main.querySelector('.error').textContent =
      'Паметта на телефона не може да се отвори. Нищо не е изтрито. Затвори дневника и го отвори пак.'
    onAction('retry', start)
    return
  }
  if (lock) showLocked()
  else showLockForm('create')
}

function showLocked(notice = '') {
  if (openDate) resume = { date: openDate, on: today() }
  show('locked')
  const names = NAMES[lock.kind]
  const form = main.querySelector('form')
  const { secret } = form.elements
  main.querySelector('.notice').textContent = notice
  text('secret', names.field)
  setNumeric(secret, lock.kind === 'pin')
  revealToggle(form)
  const forgot = main.querySelector('[data-action="forgot"]')
  forgot.textContent = names.forgot
  forgot.addEventListener('click', showForgot)
  onSubmit(form, async () => {
    // Друг прозорец може да е сменил заключването
    const latest = await vault.readLock()
    if (!latest) throw new vault.DiaryChangedError()
    lock = latest
    const session = await vault.unlock(lock, secret.value)
    if (!session) {
      secret.value = ''
      secret.focus()
      throw new InputError(NAMES[lock.kind].wrong)
    }
    return () => {
      const date = resume?.on === today() ? resume.date : today()
      resume = null
      openDay(session, date)
    }
  })
  secret.focus()
}

function showForgot() {
  show('forgot')
  const answerForm = main.querySelector('[data-form="answer"]')
  const wipeForm = main.querySelector('[data-form="wipe"]')
  if (lock.question) {
    main.querySelector('.question').textContent = lock.question
    onSubmit(answerForm, async () => {
      const raw = await vault.openWithAnswer(lock, answerForm.elements.answer.value)
      if (!raw) throw new InputError('Отговорът не е верен.')
      return () => showLockForm('recover', raw)
    })
  } else {
    answerForm.remove()
  }
  onSubmit(wipeForm, async () => {
    if (wipeForm.elements.confirm.value.trim().toLocaleUpperCase('bg') !== 'ИЗТРИЙ') {
      throw new InputError('Нищо не е изтрито. Напиши думата ИЗТРИЙ, за да потвърдиш.')
    }
    await vault.wipeDiary()
    await start()
  })
  onAction('back', () => showLocked())
}

function readChoice({ kind, secret, again, question, answer }, mode) {
  const choice = { kind: kind.value, question: question.value.trim() }
  const names = NAMES[choice.kind]
  const keepSecret = mode === 'change' && !secret.value && !again.value && choice.kind === lock.kind
  if (!keepSecret) {
    if (!secret.value) throw new InputError(`Попълни „${mode === 'create' ? names.field : names.fresh}“.`)
    if (choice.kind === 'pin' && !/^[0-9]+$/.test(secret.value)) {
      throw new InputError('ПИН-ът е само от цифри. За букви и знаци избери „Парола“.')
    }
    if (secret.value !== again.value) throw new InputError('Двете полета не съвпадат. Напиши ги пак.')
    choice.secret = secret.value
  }
  const hasAnswer = vault.normalizeAnswer(answer.value) !== ''
  if (!choice.question && hasAnswer) throw new InputError('Има отговор, но няма въпрос.')
  if (choice.question && hasAnswer) choice.answer = answer.value
  if (choice.question && !hasAnswer && choice.question !== lock?.question) {
    throw new InputError('Напиши отговор на тайния въпрос.')
  }
  return choice
}

// mode: create = първо отваряне, change = от отворен дневник, recover = след верен таен отговор
function showLockForm(mode, raw, session) {
  show('lock-form', { lockOnLeave: mode !== 'create', opened: mode === 'change' })
  const form = main.querySelector('form')
  const fields = form.elements
  main.querySelector('h2').textContent = {
    create: 'Заключи дневника',
    change: 'Смяна на заключването',
    recover: 'Избери ново заключване',
  }[mode]
  text('intro', {
    create: 'Това ще се иска при всяко отваряне.',
    change: 'Записите остават същите.',
    recover: 'Отговорът е верен. Записите остават същите.',
  }[mode])
  if (mode !== 'create') {
    fields.kind.value = lock.kind
    fields.question.value = lock.question
  }
  if (mode === 'change') {
    text('current', NAMES[lock.kind].current)
    setNumeric(fields.current, lock.kind === 'pin')
  } else {
    main.querySelector('[data-part="current"]').remove()
    main.querySelector('[data-part="keep"]').remove()
  }
  if (!lock?.question) main.querySelector('[data-part="keep-answer"]').remove()

  const showKind = () => {
    const names = NAMES[fields.kind.value]
    text('secret', mode === 'create' ? names.field : names.fresh)
    for (const input of [fields.secret, fields.again]) setNumeric(input, fields.kind.value === 'pin')
  }
  form.querySelector('.choice').addEventListener('change', showKind)
  showKind()
  revealToggle(form)

  if (mode === 'create') main.querySelector('[data-action="cancel"]').remove()
  else onAction('cancel', () => (mode === 'change' ? showDiary(session) : showLocked()))

  onSubmit(form, async () => {
    const choice = readChoice(fields, mode)
    let key = raw
    if (mode === 'change') {
      const latest = await vault.readLock()
      if (latest?.diaryId !== lock.diaryId || latest.question !== lock.question) {
        throw new vault.DiaryChangedError()
      }
      lock = latest
      key = await vault.openWithSecret(latest, fields.current.value)
      if (!key) throw new InputError(NAMES[lock.kind].wrong)
    }
    if (!choice.question && (mode === 'create' || lock.question) && await ask('no-question') !== 'yes') return
    // Заключил се е, докато се е проверявало: нищо не се сменя
    if (!form.isConnected) return
    const result = mode === 'create'
      ? await vault.createDiary(choice)
      : await vault.changeLock(lock, key, choice)
    lock = result.lock
    // Моли браузъра да не чисти записите, когато мястото в телефона свършва
    navigator.storage?.persist?.().catch(console.error)
    const notice = mode === 'create' ? '' : 'Заключването е сменено.'
    if (!form.isConnected) showLocked(notice)
    return () => (mode === 'change'
      ? showDiary(result.session, notice)
      : openDay(result.session, today(), notice))
  })
}

const asDate = (date) => new Date(`${date}T12:00`)
const dayName = (date) => new Intl.DateTimeFormat('bg-BG', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
}).format(asDate(date))

const DAMAGED = (count) => (count === 1
  ? '1 запис е повреден и не може да се отвори. Не е изтрит.'
  : `${count} записа са повредени и не могат да се отворят. Не са изтрити.`)
const NOT_SAVED = 'Не успях да запазя последното написано. Не затваряй дневника; ще опитам пак.'

// Всички записи, заедно с още незаписаните, ако паметта е отказала
async function readEntries(session) {
  await saver.flush().catch(console.error)
  const { entries, damaged } = await vault.loadEntries(session)
  const byId = new Map(entries.map((entry) => [entry.id, entry]))
  for (const entry of saver.unsaved()) byId.set(entry.id, entry)
  return { entries: [...byId.values()], damaged }
}

// Чете записите и показва екрана, само ако междувременно не е сменен или заключен
async function withEntries(session, work) {
  const from = screen
  let data
  try {
    data = await readEntries(session)
  } catch (problem) {
    console.error(problem)
    if (from !== screen) return
    show('failed')
    main.querySelector('.error').textContent =
      'Записите не могат да се прочетат. Нищо не е изтрито. Опитай пак.'
    onAction('retry', () => withEntries(session, work))
    return
  }
  if (from !== screen) return
  if (document.hidden) return showLocked()
  work(data)
}

function showDiary(session, notice = '') {
  return withEntries(session, ({ entries, damaged }) => {
    show('diary', { opened: true })
    main.querySelector('.notice').textContent = notice
    const problems = []
    if (damaged.length) problems.push(DAMAGED(damaged.length))
    if (saver.unsaved().length) problems.push(NOT_SAVED)
    main.querySelector('.error').textContent = problems.join(' ')
    if (entries.length || damaged.length) main.querySelector('.empty').remove()
    const list = main.querySelector('.days')
    for (const entry of entries.sort((a, b) => b.date.localeCompare(a.date))) {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = dayName(entry.date) +
        (entry.mood.value === null ? '' : ` · настроение ${entry.mood.value}`)
      button.addEventListener('click', () => openDay(session, entry.date))
      list.appendChild(document.createElement('li')).append(button)
    }
    onAction('today', () => openDay(session, today()))
    onAction('change', () => showLockForm('change', undefined, session))
  })
}

function openDay(session, date, notice = '') {
  return withEntries(session, ({ entries, damaged }) => {
    const found = entries.find((entry) => entry.date === date)
    const problems = damaged.length ? [DAMAGED(damaged.length)] : []
    if (saver.unsaved().length) problems.push(NOT_SAVED)
    const warning = problems.join(' ')
    showEntry(session, found ?? newEntry(date), { stored: Boolean(found), notice, warning })
  })
}

function showEntry(session, entry, { stored, notice, warning }) {
  show('entry', { opened: true })
  openDate = entry.date
  const form = main.querySelector('form')
  const fields = form.elements
  const saved = main.querySelector('[data-part="saved"]')
  const error = main.querySelector('.error')
  const remove = main.querySelector('[data-action="delete"]')
  main.querySelector('.notice').textContent = notice
  error.textContent = warning
  remove.hidden = !stored

  const showDate = () => {
    fields.date.value = entry.date
    main.querySelector('[data-part="weekday"]').textContent = dayName(entry.date)
  }
  showDate()

  let changes = 0
  async function keep() {
    if (!stored && isEmpty(entry)) return
    stored = true
    remove.hidden = false
    const change = ++changes
    saved.textContent = 'Запазва се…'
    try {
      await saver.put(session, entry)
      if (change !== changes) return
      saved.textContent = 'Запазено.'
      error.textContent = warning
    } catch (problem) {
      if (problem instanceof vault.DiaryChangedError) {
        saver.clear()
        return start()
      }
      console.error(problem)
      saved.textContent = ''
      error.textContent = NOT_SAVED
    }
  }

  for (const key of ['gave', 'took']) {
    fields[key].value = entry[key].text
    fields[key].addEventListener('input', () => {
      entry[key].text = fields[key].value
      keep()
    })
  }

  for (const key of ['gave', 'took', 'mood']) {
    const box = fields[`${key}-private`]
    const hint = box.closest('section').querySelector('[data-part="mic"]')
    box.checked = entry[key].private
    if (hint) hint.hidden = !box.checked
    box.addEventListener('change', () => {
      entry[key].private = box.checked
      if (hint) hint.hidden = !box.checked
      keep()
    })
  }

  const moods = main.querySelector('.mood')
  const showMood = () => {
    for (const button of moods.children) {
      button.setAttribute('aria-pressed', String(Number(button.textContent) === entry.mood.value))
    }
  }
  for (let value = 1; value <= 10; value += 1) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = value
    button.addEventListener('click', () => {
      entry.mood.value = entry.mood.value === value ? null : value
      showMood()
      keep()
    })
    moods.append(button)
  }
  showMood()

  // Натискане на Enter в полето за дата не бива да презарежда страницата
  form.addEventListener('submit', (event) => event.preventDefault())

  fields.date.addEventListener('change', () => {
    const date = fields.date.value
    if (!date) return showDate()
    if (date === entry.date) return
    withEntries(session, async ({ entries }) => {
      const other = entries.find((item) => item.date === date && item.id !== entry.id)
      if (other) {
        return openDay(session, date, stored
          ? `За тази дата вече има запис и отворих него. Другият остава за ${dayName(entry.date)}`
          : '')
      }
      if (!stored && isEmpty(entry)) {
        entry.date = openDate = date
        return showDate()
      }
      const from = screen
      const choice = await ask('move-entry', dayName(date))
      if (from !== screen) return
      if (choice === 'new') return openDay(session, date)
      if (choice !== 'move') return showDate()
      entry.date = openDate = date
      showDate()
      keep()
    })
  })

  onAction('days', () => showDiary(session))
  onAction('delete', async () => {
    const from = screen
    const answer = await ask('delete-entry', `Да изтрия ли записа за ${dayName(entry.date)}?`)
    if (answer !== 'yes' || from !== screen) return
    remove.disabled = true
    try {
      await saver.drop(entry.id)
      await vault.deleteEntry(session, entry.id)
    } catch (problem) {
      if (problem instanceof vault.DiaryChangedError) return start()
      console.error(problem)
      error.textContent = 'Записът не можа да бъде изтрит. Опитай пак.'
      remove.disabled = false
      return
    }
    if (from === screen) showDiary(session, 'Записът е изтрит.')
  })
}

lockNow.addEventListener('click', () => showLocked())

document.addEventListener('visibilitychange', () => {
  if (document.hidden && locksOnLeave) showLocked()
  // Ако нещо още чака да се запише
  saver.flush().catch(console.error)
  // Приложението може да стои отворено през полунощ
  showToday()
})

// Опит текстът да се скрие, преди телефонът да „снима“ екрана за последните приложения
const veil = (on) => document.documentElement.classList.toggle('veiled', on)
addEventListener('blur', () => veil(true))
addEventListener('focus', () => veil(false))
addEventListener('pointerdown', () => veil(false))

showToday()
start()

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js')
}
