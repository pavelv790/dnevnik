import {
  applyQuestions, cleanTitle, createSaver, dayBefore, DEFAULT_QUESTIONS, isEmpty, isFilled, makePrivate,
  newEntry, today, upgradeEntry,
} from './draft.js'
import { RELEASE } from './release.js'
import * as vault from './vault.js'

const main = document.querySelector('main')
const NAMES = {
  pin: { field: 'ПИН', fresh: 'Нов ПИН', current: 'Сегашен ПИН', forgot: 'Забравих ПИН-а', wrong: 'Грешен ПИН.' },
  password: { field: 'Парола', fresh: 'Нова парола', current: 'Сегашна парола', forgot: 'Забравих паролата', wrong: 'Грешна парола.' },
}

let lock // заключването, както е записано в телефона; undefined = още няма дневник
let locksOnLeave = false
let screen = 0 // расте при всяка смяна на екрана
let openSession = null // отключеният дневник на екрана; null = заключено
let settingsBack = null // къде връща „Назад“ от „Настройки“: последният отворен ден или списъкът
const openMonths = new Set() // отворените месеци във „Всички дни“; до заключването
let onLeave = null // какво да се довърши, преди екранът да се смени или заключи
const saver = createSaver(vault.saveEntry)
const questionSaver = createSaver((session, { questions }) => vault.saveQuestions(session, questions))
const lockNow = document.getElementById('lock-now')
const settings = document.getElementById('settings-open')
const HIDES_TEXT = CSS.supports('-webkit-text-security', 'disc')

class InputError extends Error {}

const copyOf = (name) => document.getElementById(name).content.cloneNode(true)

// Дневникът е изтрит: чакащото за него няма къде да се запише
function forgetUnsaved() {
  saver.clear()
  questionSaver.clear()
  showUnsaved()
}

const NOT_SAVED = 'Не успях да запазя последното написано. Не затваряй дневника; ще опитам пак.'

// Предупреждението е в горната лента, която се вижда винаги, и стои, докато записването успее
function showUnsaved() {
  const waiting = saver.unsaved().length || questionSaver.unsaved().length
  document.getElementById('not-saved').textContent = waiting ? NOT_SAVED : ''
}

async function saveWaiting() {
  await saver.flush().catch(console.error)
  await questionSaver.flush().catch(console.error)
  showUnsaved()
}

// Моли браузъра да не чисти записите, когато мястото в телефона свършва.
// При всяко отключване: веднъж отказано, може да бъде прието по-късно.
function keepStorage() {
  navigator.storage?.persist?.().catch(console.error)
}

function showToday() {
  document.getElementById('today').textContent = new Intl.DateTimeFormat('bg-BG', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(new Date())
}

// Сменя екрана. Старият изчезва изцяло, заедно с всичко написано в него.
function show(name, { lockOnLeave = true, session = null } = {}) {
  main.replaceChildren(copyOf(name))
  if (!HIDES_TEXT) for (const input of main.querySelectorAll('input.secret')) input.type = 'password'
  screen += 1
  openSession = session
  onLeave = null
  if (!session) {
    settingsBack = null
    openMonths.clear()
  }
  lockNow.hidden = settings.hidden = !session
  locksOnLeave = lockOnLeave
  showToday()
  scrollTo(0, 0)
}

function leave(work) {
  onLeave?.()
  work()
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
  main.append(copyOf(name))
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
  onLeave?.()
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
    keepStorage()
    return () => openDay(session, today())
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
    if (!isConfirmed(wipeForm.elements.confirm.value)) {
      throw new InputError('Нищо не е изтрито. Напиши думата ИЗТРИЙ, за да потвърдиш.')
    }
    await vault.wipeDiary()
    forgetUnsaved()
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
  show('lock-form', { lockOnLeave: mode !== 'create', session })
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

  if (mode === 'change') onAction('back', () => showSettings(session))
  else main.querySelector('[data-action="back"]').remove()
  if (mode === 'create') main.querySelector('[data-action="cancel"]').remove()
  else onAction('cancel', () => (mode === 'change' ? showSettings(session) : showLocked()))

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
    keepStorage()
    const notice = mode === 'create' ? '' : 'Заключването е сменено.'
    if (!form.isConnected) showLocked(notice)
    return () => (mode === 'change'
      ? showSettings(result.session, notice)
      : openDay(result.session, today(), notice))
  })
}

const asDate = (date) => new Date(`${date}T12:00`)
const dayName = (date) => new Intl.DateTimeFormat('bg-BG', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
}).format(asDate(date))

// „Декември 2026“
function monthName(date) {
  const month = new Intl.DateTimeFormat('bg-BG', { month: 'long' }).format(asDate(date))
  return `${month[0].toLocaleUpperCase('bg')}${month.slice(1)} ${date.slice(0, -6)}`
}

// Докосване показва или скрива дните на месеца
function monthButton(month, list) {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = month
  const showDays = () => {
    list.hidden = !openMonths.has(month)
    button.setAttribute('aria-expanded', String(!list.hidden))
  }
  button.addEventListener('click', () => {
    if (!openMonths.delete(month)) openMonths.add(month)
    showDays()
  })
  showDays()
  return button
}

const DAMAGED = (count) => (count === 1
  ? '1 запис е повреден и не може да се отвори. Не е изтрит.'
  : `${count} записа са повредени и не могат да се отворят. Не са изтрити.`)
const QUESTIONS_DAMAGED =
  'Твоите въпроси не могат да се прочетат и виждаш първоначалните три. Записите не са засегнати.'

const problemsIn = ({ damaged, questionsDamaged }) => [
  damaged.length && DAMAGED(damaged.length),
  questionsDamaged && QUESTIONS_DAMAGED,
].filter(Boolean).join(' ')

// Всички записи и въпросите, заедно с още незаписаното, ако паметта е отказала
async function readEntries(session) {
  await saveWaiting()
  const { entries, damaged } = await vault.loadEntries(session)
  const stored = await vault.loadQuestions(session)
  const [unsaved] = questionSaver.unsaved()
  const byId = new Map(entries.map((entry) => [entry.id, entry]))
  for (const entry of saver.unsaved()) byId.set(entry.id, entry)
  return {
    entries: [...byId.values()].map(upgradeEntry),
    damaged,
    questions: unsaved?.questions ?? stored.questions ?? structuredClone(DEFAULT_QUESTIONS),
    questionsDamaged: stored.damaged && !unsaved,
  }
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
  return withEntries(session, (data) => {
    const { entries, damaged } = data
    show('diary', { session })
    settingsBack = () => showDiary(session)
    onAction('back', () => openDay(session, today()))
    main.querySelector('.notice').textContent = notice
    main.querySelector('.error').textContent = problemsIn(data)
    if (entries.length || damaged.length) main.querySelector('.empty').remove()
    const days = main.querySelector('.days')
    let month, list
    for (const entry of entries.sort((a, b) => b.date.localeCompare(a.date))) {
      if (monthName(entry.date) !== month) {
        month = monthName(entry.date)
        const heading = document.createElement('h2')
        list = document.createElement('ul')
        heading.append(monthButton(month, list))
        days.append(heading, list)
      }
      const button = document.createElement('button')
      button.type = 'button'
      const number = entry.answers.find((answer) => answer.type === 'number' && answer.value !== null)
      button.textContent = dayName(entry.date) + (number ? ` · ${number.title} ${number.value}` : '')
      button.addEventListener('click', () => openDay(session, entry.date))
      list.appendChild(document.createElement('li')).append(button)
    }
    onAction('today', () => openDay(session, today()))
    const count = entries.length + damaged.length
    const wipe = main.querySelector('[data-action="delete-all"]')
    wipe.hidden = count === 0
    wipe.addEventListener('click', () => deleteAll(session, count))
  })
}

const isConfirmed = (value) => value.trim().toLocaleUpperCase('bg') === 'ИЗТРИЙ'

async function deleteAll(session, count) {
  const from = screen
  const answer = ask('delete-all')
  const dialog = main.querySelector('dialog')
  dialog.querySelector('[data-part="count"]').textContent =
    count === 1 ? 'Ще се изтрие 1 запис.' : `Ще се изтрият ${count} записа.`
  const yes = dialog.querySelector('[value="yes"]')
  dialog.querySelector('input').addEventListener('input', (event) => {
    yes.disabled = !isConfirmed(event.target.value)
  })
  if (await answer !== 'yes' || from !== screen) return
  const wipe = main.querySelector('[data-action="delete-all"]')
  wipe.disabled = true
  const restore = await saver.dropAll()
  try {
    await vault.deleteAllEntries(session)
  } catch (problem) {
    if (problem instanceof vault.DiaryChangedError) return start()
    restore()
    console.error(problem)
    main.querySelector('.error').textContent = 'Записите не можаха да бъдат изтрити. Опитай пак.'
    wipe.disabled = false
    return
  }
  if (from === screen) showDiary(session, 'Всички записи са изтрити.')
}

function showSettings(session, notice = '') {
  show('settings', { session })
  main.querySelector('.notice').textContent = notice
  text('release', `Версия ${RELEASE}`)
  onAction('back', () => settingsBack())
  onAction('questions', () => showQuestions(session))
  onAction('change', () => showLockForm('change', undefined, session))
  onAction('guide', () => showGuide(session))
}

function showGuide(session) {
  show('guide', { session })
  onAction('back', () => showSettings(session))
}

function openDay(session, date, notice = '') {
  return withEntries(session, (data) => {
    const { entries, questions } = data
    const found = entries.find((entry) => entry.date === date)
    let entry = found ?? newEntry(date, questions)
    // Смяната на въпросите важи веднага, но само за днес; старите дни пазят своите
    if (found && date === today()) entry = applyQuestions(found, questions)
    // Вчера и днес са празни: може би пишеш след полунощ за вчера
    const offerYesterday = !found && date === today()
      && !entries.some((other) => other.date === dayBefore(date))
    showEntry(session, entry, { stored: Boolean(found), offerYesterday, questions, notice, warning: problemsIn(data) })
  })
}

// Записва и показва под полетата дали е станало
function autosave(put, warning) {
  const saved = main.querySelector('[data-part="saved"]')
  const error = main.querySelector('.error')
  let changes = 0
  return async () => {
    const change = ++changes
    saved.textContent = 'Запазва се…'
    try {
      await put()
      if (change !== changes) return
      showUnsaved()
      saved.textContent = 'Запазено.'
      error.textContent = warning
    } catch (problem) {
      if (problem instanceof vault.DiaryChangedError) {
        forgetUnsaved()
        return start()
      }
      console.error(problem)
      saved.textContent = ''
      showUnsaved()
    }
  }
}

const TYPES = { text: 'текст', number: 'число от 1 до 10', list: 'списък с оценки' }

function showQuestions(session) {
  return withEntries(session, (data) => {
    const { entries, questions } = data
    show('questions', { session })
    const warning = problemsIn(data)
    main.querySelector('.error').textContent = warning
    const list = main.querySelector('.questions')
    const keep = autosave(() => questionSaver.put(session, { id: 'questions', questions }), warning)

    function questionItem(question, index) {
      const item = copyOf('question-item').firstElementChild
      const field = item.querySelector('textarea')
      const blank = item.querySelector('[data-part="blank"]')
      const button = (name) => item.querySelector(`[data-action="${name}"]`)
      item.querySelector('[data-part="number"]').textContent = `Въпрос ${index + 1}`
      item.querySelector('[data-part="type"]').textContent = `Отговор: ${TYPES[question.type]}`
      field.value = question.title

      // Докато полето е празно, остава текстът отпреди поправката
      let before = question.title
      field.addEventListener('focus', () => { before = question.title })
      field.addEventListener('input', () => {
        const title = cleanTitle(field.value)
        blank.hidden = title !== ''
        question.title = title || before
        keep()
      })
      field.addEventListener('blur', () => {
        blank.hidden = true
        field.value = question.title
      })

      const always = item.querySelector('input[type="checkbox"]')
      always.checked = Boolean(question.private)
      always.addEventListener('change', () => {
        question.private = always.checked
        keep()
        // Важи веднага и за днешния запис, дори да е вече попълнен. Изключването не маха нищо от него.
        const entry = entries.find(({ date }) => date === today())
        if (always.checked && entry && makePrivate(entry, question.id)) {
          autosave(() => saver.put(session, entry), warning)()
        }
      })

      const move = (name, step) => {
        button(name).disabled = !questions[index + step]
        button(name).addEventListener('click', () => {
          questions.splice(index, 1)
          questions.splice(index + step, 0, question)
          render()
          const moved = list.children[index + step]
          moved.querySelector(`[data-action="${name}"]:enabled`)?.focus()
          moved.scrollIntoView({ block: 'nearest' })
          keep()
        })
      }
      move('up', -1)
      move('down', 1)
      button('remove').addEventListener('click', async () => {
        const from = screen
        const answer = await ask('remove-question', `Махане на „${question.title}“`)
        if (answer !== 'yes' || from !== screen) return
        questions.splice(index, 1)
        render()
        keep()
      })
      return item
    }

    function render() {
      list.replaceChildren(...questions.map(questionItem))
      main.querySelector('.none').hidden = questions.length > 0
    }
    render()

    const form = main.querySelector('form')
    const { title: titleField, type } = form.elements
    function addQuestion() {
      const title = cleanTitle(titleField.value)
      if (!title) return false
      questions.push({ id: crypto.randomUUID(), title, type: type.value })
      form.reset()
      render()
      keep()
      return true
    }
    onSubmit(form, async () => {
      if (!addQuestion()) throw new InputError('Напиши въпроса.')
      list.lastElementChild.scrollIntoView({ block: 'center' })
    })
    // Написаното се добавя и без бутона: при излизане от екрана и при заключване
    onLeave = addQuestion
    onAction('today', () => leave(() => openDay(session, today())))
    onAction('back', () => leave(() => showSettings(session)))
  })
}

// Един въпрос във вечерния запис; keep записва след всяка промяна в answer
function answerSection(answer, keep) {
  const section = copyOf(`answer-${answer.type}`).firstElementChild
  section.querySelector('[data-part="title"]').textContent = answer.title
  const box = section.querySelector('input[type="checkbox"]')
  const hint = section.querySelector('[data-part="mic"]')
  const showPrivate = () => {
    box.checked = answer.private
    if (hint) hint.hidden = !answer.private
  }
  showPrivate()
  box.addEventListener('change', () => {
    answer.private = box.checked
    showPrivate()
    keep()
  })

  if (answer.type === 'text') {
    const field = section.querySelector('textarea')
    field.value = answer.text
    field.addEventListener('input', () => {
      answer.text = field.value
      keep()
    })
    return section
  }

  if (answer.type === 'list') {
    listRows(section, answer, keep)
    return section
  }

  fillScale(section.querySelector('.scale'), answer.title, answer, keep)
  return section
}

// Бутоните от 1 до 10; второ докосване на избраното число го маха
function fillScale(scale, label, target, changed) {
  scale.setAttribute('aria-label', label)
  const showValue = () => {
    for (const button of scale.children) {
      button.setAttribute('aria-pressed', String(Number(button.textContent) === target.value))
    }
  }
  for (let value = 1; value <= 10; value += 1) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = value
    button.addEventListener('click', () => {
      target.value = target.value === value ? null : value
      showValue()
      changed()
    })
    scale.append(button)
  }
  showValue()
}

// Списък с оценки: по едно нещо на ред. В записа влизат само редовете, в които има нещо.
function listRows(section, answer, keep) {
  const list = section.querySelector('.rows')
  const rows = answer.items.map((row) => ({ ...row }))
  const addBlank = () => rows.push({ text: '', value: null })
  if (!rows.length) addBlank()
  const changed = () => {
    answer.items = rows.filter(isFilled).map((row) => ({ ...row }))
    keep()
  }

  function rowItem(row, index) {
    const item = copyOf('list-row').firstElementChild
    const name = `Нещо ${index + 1}`
    const field = item.querySelector('textarea')
    // Номерът не се вижда; нужен е само на четеца на екрана
    field.setAttribute('aria-label', name)
    field.value = row.text
    field.addEventListener('input', () => {
      row.text = field.value
      changed()
    })
    fillScale(item.querySelector('.scale'), `${answer.title} ${name}, оценка`, row, changed)
    item.querySelector('[data-action="remove"]').addEventListener('click', async () => {
      // Празният ред изчезва веднага; за попълнения се пита
      if (isFilled(row)) {
        const from = screen
        const what = row.text.trim() ? `„${row.text.trim()}“` : 'този ред'
        if (await ask('remove-row', `Да махна ли ${what}?`) !== 'yes' || from !== screen) return
      }
      const filled = isFilled(row)
      rows.splice(rows.indexOf(row), 1)
      if (!rows.length) addBlank()
      render()
      if (filled) changed()
    })
    return item
  }

  const render = () => list.replaceChildren(...rows.map(rowItem))
  render()
  section.querySelector('[data-action="more"]').addEventListener('click', () => {
    // Вече има празен ред накрая: пише се в него, вместо да се трупат празни
    if (isFilled(rows.at(-1))) {
      addBlank()
      list.append(rowItem(rows.at(-1), rows.length - 1))
    }
    list.lastElementChild.querySelector('textarea').focus()
  })
}

function showEntry(session, entry, { stored, offerYesterday, questions, notice, warning }) {
  show('entry', { session })
  settingsBack = () => openDay(session, entry.date)
  const days = main.querySelector('[data-action="days"]')
  const form = main.querySelector('form')
  const fields = form.elements
  const error = main.querySelector('.error')
  const remove = main.querySelector('[data-action="delete"]')
  main.querySelector('.notice').textContent = notice
  error.textContent = warning
  remove.hidden = !stored

  const yesterday = main.querySelector('[data-action="yesterday"]')
  const from = entry.date
  yesterday.addEventListener('click', () => openDay(session, dayBefore(from)))

  const showDate = () => {
    yesterday.hidden = !offerYesterday || stored || entry.date !== from
    const isToday = entry.date === today()
    days.textContent = isToday ? 'Всички дни' : 'Назад'
    fields.date.value = entry.date
    main.querySelector('[data-part="weekday"]').textContent = dayName(entry.date)
    main.querySelector('[data-part="old"]').hidden = !stored || entry.date >= today()
  }
  showDate()

  const save = autosave(() => saver.put(session, entry), warning)
  function keep() {
    if (!stored && isEmpty(entry, questions)) return
    stored = true
    remove.hidden = false
    yesterday.hidden = true
    save()
  }

  const answers = main.querySelector('.answers')
  for (const answer of entry.answers) answers.append(answerSection(answer, keep))
  const none = main.querySelector('.none')
  none.hidden = entry.answers.length > 0
  none.querySelector('button').addEventListener('click', () => showQuestions(session))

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
      if (!stored && isEmpty(entry, questions)) {
        entry.date = date
        return showDate()
      }
      const from = screen
      const choice = await ask('move-entry', dayName(date))
      if (from !== screen) return
      if (choice === 'new') return openDay(session, date)
      if (choice !== 'move') return showDate()
      entry.date = date
      showDate()
      keep()
    })
  })

  days.addEventListener('click', () => showDiary(session))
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
settings.addEventListener('click', () => {
  const session = openSession
  leave(() => showSettings(session))
})

document.addEventListener('visibilitychange', () => {
  if (document.hidden && locksOnLeave) showLocked()
  // Ако нещо още чака да се запише
  saveWaiting()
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
