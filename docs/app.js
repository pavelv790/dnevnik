import {
  BackupError, compare, copyReminder, fileName, hasNothing, isNothingNew, makeBackup, newChoice, planRestore, readBackup, versionOf,
} from './backup.js'
import {
  chartFileName, chartsOf, exportOf, layout, monthPeriod, pointsIn, stepMonth, stepYear, tooBig, toPage, toPicture, toSvg,
  yearPeriod,
} from './chart.js'
import {
  addQuestionTo, applyQuestions, asDate, cleanTitle, createSaver, dayBefore, dayName, DEFAULT_QUESTIONS, hasNumber, isAnswered,
  isEmpty, isFilled, isListed, isRecord, isUnfinished, kindMark, makePrivate, missingFrom, newEntry, numberText, numericDate,
  parseAmount, shortDay, showAmount, today, upgradeEntry, upgradeQuestion,
} from './draft.js'
import { RELEASE } from './release.js'
import { findInEntry, searchPattern } from './search.js'
import { exposedIn, FORMATS, inPeriod, lastWeek, linesOf, makeFile, privateIn, selectDays } from './send.js'
import * as vault from './vault.js'

const main = document.querySelector('main')
// Мястото в залепената горна лента за „Назад“ / „Всички дни“
const nav = document.getElementById('nav')
const NAMES = {
  pin: { field: 'ПИН', fresh: 'Нов ПИН', current: 'Сегашен ПИН', forgot: 'Забравих ПИН-а', wrong: 'Грешен ПИН.' },
  password: { field: 'Парола', fresh: 'Нова парола', current: 'Сегашна парола', forgot: 'Забравих паролата', wrong: 'Грешна парола.' },
}

let lock // заключването, както е записано в телефона; undefined = още няма дневник
let locksOnLeave = false
let screen = 0 // расте при всяка смяна на екрана
let openSession = null // отключеният дневник на екрана; null = заключено
let settingsBack = null // къде връща „Назад“ от „Настройки“: последният отворен ден или списъкът
let backupBack = null // къде връща „Назад“ от резервното копие; null = в „Настройки“
// Започнатото възстановяване: { file, choice, safety, atSafety }. Чака и при заключване, затова пази
// само файла и избора, без текст от записите.
let restoring = null
const openMonths = new Set() // отворените месеци във „Всички дни“; до заключването
let searched = '' // търсеното във „Всички дни“; до заключването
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
  restoring = null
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

function setNav(button) {
  nav.replaceChildren(...(button ? [button] : []))
  document.querySelector('header h1').hidden = !!button
}

// Браузърът подрежда датата в своето поле според своя език, затова полето е невидимо
// върху надпис „30.12.2026“, а докосването му отваря календара
function showPicked(input) {
  input.previousElementSibling.textContent = input.value ? numericDate(input.value) : 'Избери'
}
function setDate(input, value) {
  input.value = value
  showPicked(input)
}
function openCalendar(input, event) {
  if (!input.showPicker) return input.focus()
  event.preventDefault()
  input.showPicker()
}
function readyDates() {
  for (const input of main.querySelectorAll('.datebox input')) {
    showPicked(input)
    input.addEventListener('input', () => showPicked(input))
    input.addEventListener('change', () => showPicked(input))
    input.addEventListener('click', (event) => openCalendar(input, event))
  }
}

// Сменя екрана. Старият изчезва изцяло, заедно с всичко написано в него.
function show(name, { lockOnLeave = true, session = null } = {}) {
  main.replaceChildren(copyOf(name))
  if (!HIDES_TEXT) for (const input of main.querySelectorAll('input.secret')) input.type = 'password'
  readyDates()
  // Бутонът за връщане отива в горната лента, за да се вижда и при превъртане; там замества заглавието
  setNav(main.querySelector('[data-action="back"], [data-action="days"]'))
  screen += 1
  openSession = session
  onLeave = null
  if (!session) {
    settingsBack = null
    backupBack = null
    openMonths.clear()
    searched = ''
  } else if (!name.startsWith('restore')) restoring = null
  lockNow.hidden = !session
  // На самия екран „Настройки“ бутонът към него не би направил нищо
  settings.hidden = !session || name === 'settings'
  locksOnLeave = lockOnLeave
  showToday()
  // В записа денят стои до датата му; още един ред само заема място
  document.getElementById('today').hidden = name === 'entry'
  scrollTo(0, 0)
}

function leave(work) {
  onLeave?.()
  work()
}

const text = (name, value) => { main.querySelector(`[data-text="${name}"]`).textContent = value }
const onAction = (name, work) =>
  (main.querySelector(`[data-action="${name}"]`) ?? nav.querySelector(`[data-action="${name}"]`))
    .addEventListener('click', work)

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
  main.querySelector('.notice').textContent = notice || (restoring ? RESTORE_WAITS : '')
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
    return () => (restoring ? continueRestore(session) : openDay(session, today()))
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
  wipeForm.elements.confirm.addEventListener('input', (event) => {
    wipeForm.querySelector('button').disabled = !isConfirmed(event.target.value)
  })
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
  else setNav(null)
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
  const days = [...byId.values()].map(upgradeEntry)
  return {
    entries: days.filter(isRecord),
    // Дните без нито един отговор: помнят се, но не са записи и не се броят никъде
    blank: days.filter((entry) => !isRecord(entry)),
    damaged,
    questions: unsaved?.questions ?? stored.questions?.map(upgradeQuestion) ?? structuredClone(DEFAULT_QUESTIONS),
    questionsDamaged: stored.damaged && !unsaved,
    untouched: !unsaved && !stored.questions,
    lastCopy: await vault.loadCopyDate(session),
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
    offerCleanup(session, data, (done) => showDiary(session, done))
    if (entries.length || damaged.length) main.querySelector('.empty').remove()
    const days = main.querySelector('.days')
    const dayButton = (entry) => {
      const button = document.createElement('button')
      button.type = 'button'
      const number = entry.answers.find(hasNumber)
      button.textContent = dayName(entry.date) + (number ? ` · ${number.title} ${numberText(number)}` : '')
      button.addEventListener('click', () => openDay(session, entry.date))
      return button
    }
    let month, list
    for (const entry of entries.sort((a, b) => b.date.localeCompare(a.date))) {
      if (monthName(entry.date) !== month) {
        month = monthName(entry.date)
        const heading = document.createElement('h2')
        list = document.createElement('ul')
        heading.append(monthButton(month, list))
        days.append(heading, list)
      }
      list.appendChild(document.createElement('li')).append(dayButton(entry))
    }
    const chart = main.querySelector('[data-action="chart"]')
    chart.hidden = !entries.length
    chart.addEventListener('click', () => showChart(session))
    const count = entries.length + damaged.length
    const wipe = main.querySelector('[data-action="delete-all"]')
    wipe.addEventListener('click', () => deleteAll(session, count))

    const search = main.querySelector('.search')
    const field = search.querySelector('input')
    const found = main.querySelector('.found')
    search.hidden = !entries.length
    field.value = searched
    // Докато се търси, месеците и „Изтрий всички записи“ са скрити
    const nothing = main.querySelector('.nothing')
    let round = 0
    function showFound() {
      const mine = ++round
      const pattern = searchPattern(searched)
      days.hidden = Boolean(pattern)
      wipe.hidden = Boolean(pattern) || count === 0
      found.replaceChildren()
      nothing.hidden = true
      if (!pattern) return
      // На порции, за да не замръзва писането при много записи. Накрая се виждат всички.
      let next = 0
      const more = () => {
        if (mine !== round || !found.isConnected) return
        const until = performance.now() + 30
        while (next < entries.length && performance.now() < until) {
          const entry = entries[next++]
          const hits = findInEntry(entry, pattern)
          if (!hits.length) continue
          const item = document.createElement('li')
          item.append(dayButton(entry), ...hits.map(hitLine))
          found.append(item)
        }
        if (next < entries.length) setTimeout(more)
        else nothing.hidden = found.childElementCount > 0
      }
      more()
    }
    field.addEventListener('input', () => {
      searched = field.value
      showFound()
    })
    // Бутонът за търсене на клавиатурата я прибира, за да се видят намерените дни
    field.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') field.blur()
    })
    showFound()
  })
}

function showChart(session) {
  return withEntries(session, (data) => {
    show('chart', { session })
    settingsBack = () => showChart(session)
    onAction('back', () => showDiary(session))
    const part = (name) => main.querySelector(`[data-part="${name}"]`)
    const notice = main.querySelector('.notice')
    const error = main.querySelector('.error')
    error.textContent = problemsIn(data)
    const charts = chartsOf(data.entries, data.questions)
      // Махнат въпрос остава, ако има числа; сегашен винаги
      .filter(({ listed, points }) => listed || points.length)
    part('no-questions').hidden = charts.length > 0
    part('charts').hidden = !charts.length
    if (!charts.length) return

    let current = charts[0]
    let kind = 'month'
    let month = today().slice(0, -3)
    let year = today().slice(0, -6)
    const [from, to] = main.querySelectorAll('.dates input')
    const first = monthPeriod(month)
    setDate(from, first.from)
    setDate(to, first.to)
    const plot = main.querySelector('.plot')
    const withPrivate = part('private').querySelector('input')
    const buttons = { picture: main.querySelector('[data-action="picture"]'), page: main.querySelector('[data-action="page"]') }

    // Какво не е наред с датите; '' = наред
    function datesProblem() {
      if (kind !== 'dates') return ''
      if (!from.value || !to.value) return 'Избери двете дати.'
      return from.value > to.value ? 'Първата дата е след втората.' : ''
    }
    const periodNow = () => ({
      month: () => monthPeriod(month),
      year: () => yearPeriod(year),
      dates: () => ({ from: from.value, to: to.value }),
      all: () => null,
    })[kind]()
    const exported = (list) => (datesProblem() ? [] : exportOf(charts, periodNow(), withPrivate.checked, list))
    const canDraw = (list) => list.some((item) => layout(item, 420))

    function showExport() {
      const points = datesProblem() ? [] : charts.flatMap((chart) => pointsIn(chart, periodNow()))
      const mine = points.filter((point) => point.private).length
      part('private').hidden = !mine
      text('summary', mine && !withPrivate.checked
        ? `Без ${countOf(mine, 'лично число', 'лични числа')}.` : '')
      const exposed = points.filter((point) => point.exposed).length
      // Картинката е само на избрания въпрос; предупреждението казва къде влизат
      const where = pointsIn(current, periodNow()).some((point) => point.exposed) ? '' : 'във файла с всички графики '
      main.querySelector('.warn').textContent = exposed
        ? `Внимание: ${where}${exposed === 1 ? 'влиза 1 старо число' : `влизат ${exposed} стари числа`} на въпрос, който сега е винаги „Лично“. В онзи ден не е отбелязано. Ако не искаш да излезе, отвори деня и включи „Лично“ под отговора.`
        : ''
      buttons.picture.disabled = !canDraw(exported([current]))
      buttons.page.disabled = !canDraw(exported(charts))
    }

    function showPlot() {
      const problem = datesProblem()
      const points = problem ? [] : pointsIn(current, periodNow())
      const chart = layout({ type: current.type, points, period: periodNow() }, plot.clientWidth)
      text('title', current.title + kindMark(current, charts))
      text('point', chart ? 'Докосни графиката, за да видиш деня и числото.' : '')
      text('big', tooBig(points))
      plot.replaceChildren()
      if (chart) drawPlot(plot, chart, current.title)
      else if (problem || !points.length) {
        const empty = document.createElement('p')
        empty.textContent = problem || 'Няма числа за този период'
        plot.append(empty)
      }
    }

    // Всяка смяна и всяко запазване започват без „Лично“
    function render() {
      withPrivate.checked = false
      for (const [index, button] of [...part('which').children].entries()) {
        button.setAttribute('aria-pressed', String(charts[index] === current))
      }
      for (const button of main.querySelectorAll('.kinds button')) {
        button.setAttribute('aria-pressed', String(button.value === kind))
      }
      const steps = kind === 'month' || kind === 'year'
      main.querySelector('.step').hidden = !steps
      main.querySelector('.dates').hidden = kind !== 'dates'
      text('period', kind === 'month' ? monthName(`${month}-01`) : year)
      for (const [name, label] of [['earlier', 'Предишн'], ['later', 'Следващ']]) {
        main.querySelector(`[data-action="${name}"]`).setAttribute('aria-label',
          kind === 'month' ? `${label}${name === 'earlier' ? 'ия' : ''} месец` : `${label}а година`)
      }
      showPlot()
      showExport()
    }
    const change = (work) => () => {
      notice.textContent = ''
      error.textContent = problemsIn(data)
      work()
      render()
    }

    part('which').append(...charts.map((chart) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = chart.title + kindMark(chart, charts)
      button.addEventListener('click', change(() => { current = chart }))
      return button
    }))
    for (const button of main.querySelectorAll('.kinds button')) {
      button.addEventListener('click', change(() => { kind = button.value }))
    }
    const step = (by) => change(() => {
      if (kind === 'month') month = stepMonth(month, by)
      else year = stepYear(year, by)
    })
    onAction('earlier', step(-1))
    onAction('later', step(1))
    for (const field of [from, to]) field.addEventListener('change', change(() => {}))
    withPrivate.addEventListener('change', showExport)

    async function save(list, make) {
      const mine = screen
      const chosen = exported(list)
      if (!canDraw(chosen)) return
      const hidden = chosen.flatMap(({ points }) => points.filter((point) => point.private))
      if (hidden.length) {
        const answer = ask('chart-private')
        main.querySelector('dialog [data-part="said"]').append(...hidden.map((point, index) => {
          const line = document.createElement('p')
          line.className = 'said'
          // Въпросът се пише веднъж, над числата си
          if (point.title !== hidden[index - 1]?.title) {
            const title = document.createElement('strong')
            title.textContent = point.title
            line.append(title)
          }
          line.append(`${dayName(point.date)}: ${point.text}`)
          return line
        }))
        if (await answer !== 'yes' || mine !== screen) return
      }
      try {
        const file = await make(chosen)
        if (mine !== screen) return
        download(file)
        render()
        notice.textContent = `Файлът е ${file.name}. Виж дали е при изтеглените файлове на телефона („Изтегляния“). ${NOT_THERE}`
      } catch (problem) {
        console.error(problem)
        if (mine !== screen) return
        error.textContent = 'Файлът не можа да се направи. Опитай пак.'
      }
      scrollTo(0, 0)
    }
    buttons.picture.addEventListener('click', () => save([current], async (chosen) => {
      const picture = await toPicture(chosen[0], document.createElement('canvas'))
      if (!picture) throw new Error('toBlob')
      return new File([picture], chartFileName(chosen, 'png'), { type: 'image/png' })
    }))
    buttons.page.addEventListener('click', () => save(charts, (chosen) =>
      new File([toPage(chosen)], chartFileName(chosen, 'html'), { type: 'text/html' })))
    render()
  })
}

// Графиката на екрана; докосване (или стрелките) показва деня и числото на най-близката точка
function drawPlot(plot, chart, title) {
  plot.innerHTML = toSvg(chart, title)
  const svg = plot.firstElementChild
  svg.tabIndex = 0
  const circles = [...svg.querySelectorAll('circle')]
  let chosen = -1
  const choose = (index) => {
    circles[chosen]?.classList.remove('chosen')
    chosen = index
    circles[index].classList.add('chosen')
    // Последният елемент е най-отгоре
    svg.append(circles[index])
    const { point } = chart.dots[index]
    text('point', `${dayName(point.date)}: ${point.text}${point.private ? ' (лично)' : ''}`)
  }
  const touch = (event) => {
    const box = svg.getBoundingClientRect()
    const x = (event.clientX - box.left) / box.width * chart.width
    const y = (event.clientY - box.top) / box.height * chart.height
    let nearest = 0
    const away = (dot) => Math.abs(dot.x - x) * 1000 + Math.abs(dot.y - y)
    for (const [index, dot] of chart.dots.entries()) if (away(dot) < away(chart.dots[nearest])) nearest = index
    choose(nearest)
  }
  svg.addEventListener('pointerdown', touch)
  svg.addEventListener('pointermove', touch)
  svg.addEventListener('keydown', (event) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!by) return
    event.preventDefault()
    choose(Math.min(chart.dots.length - 1, Math.max(0, chosen + by)))
  })
}

// Едно намерено място: малко текст около търсеното, то е удебелено
function hitLine(hit) {
  const line = document.createElement('p')
  line.className = 'hit'
  const match = document.createElement('strong')
  match.textContent = hit.match
  line.append(hit.before, match, hit.after)
  if (hit.private) {
    const mark = document.createElement('small')
    mark.textContent = 'Лично'
    line.append(mark)
  }
  return line
}

// Бутон под съобщението за повредени записи. again показва същия екран наново.
function offerCleanup(session, { damaged }, again) {
  if (!damaged.length) return
  const one = damaged.length === 1
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'cleanup danger'
  button.textContent = one ? 'Изтрий го' : 'Изтрий повредените'
  const error = main.querySelector('.error')
  error.after(button)
  button.addEventListener('click', async () => {
    const from = screen
    const answer = ask('delete-damaged', one
      ? 'Да изтрия ли повредения запис?' : `Да изтрия ли ${damaged.length} повредени записа?`)
    main.querySelector('dialog [data-part="many"]').hidden = one
    if (await answer !== 'yes' || from !== screen) return
    button.disabled = true
    try {
      await vault.deleteEntries(session, damaged)
    } catch (problem) {
      if (problem instanceof vault.DiaryChangedError) return start()
      console.error(problem)
      error.textContent = 'Изтриването не стана. Опитай пак.'
      button.disabled = false
      return
    }
    if (from === screen) again(one ? 'Повреденият запис е изтрит.' : 'Повредените записи са изтрити.')
  })
}

const isConfirmed = (value) => value.trim().toLocaleUpperCase('bg') === 'ИЗТРИЙ'

async function deleteAll(session, count) {
  const from = screen
  const answer = ask('delete-all')
  const dialog = main.querySelector('dialog')
  dialog.querySelector('[data-part="count"]').textContent =
    count === 1 ? 'Ще се изтрие 1 запис.' : `Ще се изтрият ${count} записа.`
  dialog.querySelector('[data-part="final"]').textContent =
    count === 1 ? 'Не може да се върне.' : 'Не могат да се върнат.'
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
  onAction('backup', () => {
    backupBack = null
    showBackup(session)
  })
  onAction('send', () => showSend(session))
  onAction('guide', () => showGuide(session))
}

// Браузърът може да спре свалянето, без дневникът да разбере
const NOT_THERE = 'Няма го там? Виж „Ръководство“.'
const countOf = (number, one, many) => `${number} ${number === 1 ? one : many}`

// Подава файла на телефона. Дали е запазен, браузърът не казва.
function download(file) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

const backupOf = ({ entries, questions, damaged, questionsDamaged }) =>
  makeBackup({ entries, questions: questionsDamaged ? null : questions, damaged: damaged.length })

const backupFile = (name, data) => new File([backupOf(data)], name, { type: 'application/json' })

const NOT_IN_COPY = ({ damaged, questionsDamaged }) => [
  damaged.length === 1 && 'Един запис е повреден и не е в резервното копие.',
  damaged.length > 1 && `${damaged.length} записа са повредени и не са в резервното копие.`,
  questionsDamaged && 'Твоите въпроси не могат да се прочетат и не са в резервното копие.',
].filter(Boolean).join(' ')

function showBackup(session, notice = '') {
  return withEntries(session, (data) => {
    show('backup', { session })
    settingsBack ??= () => openDay(session, today())
    onAction('back', () => (backupBack ? backupBack() : showSettings(session)))
    const error = main.querySelector('.error')
    error.textContent = problemsIn(data)
    main.querySelector('.notice').textContent = notice
    offerCleanup(session, data, (done) => showBackup(session, done))
    const showLast = (date) => text('last', date
      ? `Последното резервно копие е от ${shortDay(date)}`
      : 'Още няма резервно копие.')
    showLast(data.lastCopy)
    onAction('copy', async () => {
      if (hasNothing(data)) {
        main.querySelector('.notice').textContent = 'Още няма какво да се запази.'
        return scrollTo(0, 0)
      }
      const from = screen
      if (await ask('copy-warning') !== 'yes' || from !== screen) return
      try {
        const name = fileName()
        const latest = await readEntries(session)
        if (from !== screen) return
        download(backupFile(name, latest))
        main.querySelector('.notice').textContent =
          `${latest.entries.length ? `В резервното копие има ${countOf(latest.entries.length, 'запис', 'записа')}` : 'Няма записи, запазени са само въпросите ти'}. Файлът е ${name}. Виж дали е при изтеглените файлове на телефона („Изтегляния“) и го прехвърли на компютъра. ${NOT_THERE}`
        error.textContent = NOT_IN_COPY(latest)
        scrollTo(0, 0)
        // Копие без нито един запис не пази нищо написано: напомнянето остава
        if (!latest.entries.length) return
        await vault.saveCopyDate(session, today())
        if (from === screen) showLast(today())
      } catch (problem) {
        if (problem instanceof vault.DiaryChangedError) return start()
        console.error(problem)
        if (from === screen) error.textContent = 'Нещо се обърка. Виж дали файлът е запазен, или опитай пак.'
      }
    })
    onAction('restore', () => pickFile(session))
  })
}

const RESTORE_WAITS = 'Отключи, за да продължи възстановяването от резервно копие.'
let picker = null // пази полето за файл живо, докато телефонът показва своя прозорец

// Прозорецът за избор на файл скрива дневника и той се заключва; избраният файл изчаква отключването
function pickFile({ diaryId }) {
  picker = document.createElement('input')
  picker.type = 'file'
  picker.addEventListener('change', (event) => {
    const [file] = event.target.files
    picker = null
    if (!file || lock?.diaryId !== diaryId) return
    restoring = { file, choice: newChoice(), safety: null }
    if (openSession) showRestore(openSession)
    else if (main.querySelector('[data-action="forgot"]')) main.querySelector('.notice').textContent = RESTORE_WAITS
  })
  picker.click()
}

// Въпросът и целият отговор
function saidPart(answer) {
  const part = document.createElement('p')
  part.className = 'said'
  const title = document.createElement('strong')
  title.textContent = answer.title
  part.append(title, linesOf(answer).join('\n'))
  if (answer.private) {
    const mark = document.createElement('small')
    mark.textContent = 'Лично'
    part.append(mark)
  }
  return part
}

// Какво пише в един запис
const contentOf = (entry) => entry.answers.filter(isAnswered).map(saidPart)

const titleOf = (question) => question.title + (question.private ? ' (винаги „Лично“)' : '')

// Чете файла и дневника наново: между два екрана може да е имало заключване
async function withRestore(session, work) {
  const mine = restoring
  const from = screen
  let backup
  try {
    backup = readBackup(await mine.file.text())
  } catch (problem) {
    if (!(problem instanceof BackupError)) console.error(problem)
    if (from !== screen) return
    show('restore', { session })
    settingsBack ??= () => openDay(session, today())
    main.querySelector('.error').textContent = `${problem instanceof BackupError
      ? problem.message : 'Файлът не може да се прочете.'} Нищо не е променено.`
    for (const part of main.querySelectorAll('[data-part], [data-action="next"], [data-text="about"]')) part.hidden = true
    main.querySelector('[data-action="cancel"]').hidden = true
    onAction('back', () => showBackup(session))
    return
  }
  return withEntries(session, (phone) => {
    if (restoring !== mine) return
    settingsBack ??= () => openDay(session, today())
    work({ backup, phone, diff: compare(backup, phone), choice: mine.choice })
  })
}

const continueRestore = (session) => (restoring.atSafety ? showSafety(session) : showRestore(session))

function showRestore(session) {
  restoring.atSafety = false
  return withRestore(session, ({ backup, phone, diff, choice }) => {
    show('restore', { session })
    for (const name of ['back', 'cancel']) onAction(name, () => showBackup(session))
    text('about', `${backup.created ? `Резервното копие е от ${shortDay(today(new Date(backup.created)))} ` : ''}В него има ${countOf(backup.entries.length, 'запис', 'записа')}.`)
    const error = main.querySelector('.error')
    error.textContent = [
      backup.badEntries && `Във файла има ${countOf(backup.badEntries, 'запис, който не може да се прочете', 'записа, които не могат да се прочетат')}.`,
      backup.badQuestions && 'Част от въпросите във файла не могат да се прочетат.',
      problemsIn(phone),
    ].filter(Boolean).join(' ')
    const part = (name) => main.querySelector(`[data-part="${name}"]`)
    const next = main.querySelector('[data-action="next"]')
    const nothing = isNothingNew(diff)
    part('nothing').hidden = !nothing
    next.hidden = nothing
    if (nothing) main.querySelector('[data-action="cancel"]').hidden = true
    part('missing').hidden = !diff.missing.length
    part('different').hidden = !diff.different.length
    part('questions').hidden = !diff.questions

    const mark = (set, key, on) => (on ? set.add(key) : set.delete(key))

    text('missing', diff.missing.length === 1
      ? 'Този ден го има в резервното копие, а в телефона го няма. Добавя се, ако има отметка.'
      : `Тези ${diff.missing.length} дни ги има в резервното копие, а в телефона ги няма. Добавят се тези с отметка.`)
    const all = part('all')
    all.parentNode.hidden = diff.missing.length < 2
    const boxes = []
    const showAll = () => { all.checked = boxes.every((box) => box.checked) }
    for (const { index, entry } of diff.missing) {
      const item = copyOf('restore-day').firstElementChild
      const box = item.querySelector('input')
      item.querySelector('[data-part="title"]').textContent = dayName(entry.date)
      item.querySelector('[data-part="content"]').append(...contentOf(entry))
      box.checked = !choice.skipped.has(index)
      box.addEventListener('change', () => {
        mark(choice.skipped, index, !box.checked)
        showAll()
      })
      boxes.push(box)
      part('missing').querySelector('ul').append(item)
    }
    showAll()
    all.addEventListener('change', () => {
      for (const box of boxes) box.checked = all.checked
      for (const { index } of diff.missing) mark(choice.skipped, index, !all.checked)
    })

    part('bulk').hidden = diff.different.length < 2
    const pairs = []
    for (const { index, entry, phone: other } of diff.different) {
      const item = copyOf('restore-pair').firstElementChild
      item.querySelector('[data-part="title"]').textContent = dayName(entry.date)
      item.querySelector('[data-part="phone"]').append(...contentOf(other))
      item.querySelector('[data-part="copy"]').append(...contentOf(entry))
      const radios = [...item.querySelectorAll('input')]
      const pick = (version) => {
        mark(choice.fromCopy, index, version === 'copy')
        for (const radio of radios) radio.checked = radio.value === version
      }
      for (const radio of radios) {
        radio.name = `day-${index}`
        radio.addEventListener('change', () => pick(radio.value))
      }
      pick(choice.fromCopy.has(index) ? 'copy' : 'phone')
      pairs.push(pick)
      part('different').querySelector('ul').append(item)
    }
    onAction('all-phone', () => pairs.forEach((pick) => pick('phone')))
    onAction('all-copy', () => pairs.forEach((pick) => pick('copy')))

    for (const [index, row] of (diff.questions ?? []).entries()) {
      const item = copyOf('restore-question').firstElementChild
      const inside = (name) => item.querySelector(`[data-part="${name}"]`)
      const box = item.querySelector('input')
      const changed = row.phone && row.copy && titleOf(row.phone) !== titleOf(row.copy)
      const show = () => {
        inside('title').textContent = titleOf(
          row.phone && row.copy ? row[versionOf(diff, choice, row)] : row.phone ?? row.copy)
      }
      show()
      inside('where').textContent = changed ? 'Различен е в телефона и в резервното копие. Кой да остане?'
        : row.phone && row.copy ? 'В телефона и в резервното копие'
          : row.phone ? 'Само в телефона' : 'Само в резервното копие'
      box.checked = !choice.dropped.has(row.key)
      box.addEventListener('change', () => {
        mark(choice.dropped, row.key, !box.checked)
        inside('versions').hidden = !changed || !box.checked
      })
      inside('versions').hidden = !changed || !box.checked
      if (changed) {
        inside('phone').textContent = `От телефона: ${titleOf(row.phone)}`
        inside('copy').textContent = `От резервното копие: ${titleOf(row.copy)}`
        for (const radio of inside('versions').querySelectorAll('input')) {
          radio.name = `question-${index}`
          radio.checked = radio.value === versionOf(diff, choice, row)
          radio.addEventListener('change', () => {
            choice.versions.set(row.key, radio.value)
            show()
          })
        }
      }
      part('questions').querySelector('ul').append(item)
    }

    const warning = error.textContent
    next.addEventListener('click', () => {
      const plan = planRestore(diff, choice, phone)
      if (!plan.entries.length && !plan.questions) {
        error.textContent = [warning, 'С този избор няма какво да се промени.'].filter(Boolean).join(' ')
        return scrollTo(0, 0)
      }
      // Празен дневник: няма какво да се пази
      if (!phone.entries.length && !phone.damaged.length && phone.untouched) return confirmRestore(session)
      showSafety(session)
    })
  })
}

// Отпечатък на сегашното: копието важи само ако оттогава нищо не е променено
async function stateOf({ entries, questions }) {
  const bytes = new TextEncoder().encode(JSON.stringify([entries, questions]))
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].join()
}

function showSafety(session) {
  return withRestore(session, async ({ phone }) => {
    const mine = restoring
    mine.atSafety = true
    const from = screen
    const state = await stateOf(phone)
    if (from !== screen) return
    show('restore-safety', { session })
    onAction('back', () => showRestore(session))
    onAction('cancel', () => showBackup(session))
    const showMade = () => {
      const made = mine.safety?.state === state
      main.querySelector('[data-part="made"]').hidden = !made
      const button = main.querySelector('[data-action="copy"]')
      button.textContent = made ? 'Направи го още веднъж' : 'Направи резервно копие на сегашното'
      main.querySelector('.notice').textContent = made ? `Файлът е ${mine.safety.name}.` : ''
    }
    showMade()
    main.querySelector('.error').textContent = NOT_IN_COPY(phone)
    onAction('copy', () => {
      const name = fileName('Дневник преди възстановяване от backup')
      download(backupFile(name, phone))
      mine.safety = { name, state }
      showMade()
    })
    onAction('next', () => confirmRestore(session, state))
  })
}

// state: на какво е направено копието; без него дневникът трябва да е още празен
function confirmRestore(session, state) {
  return withRestore(session, async ({ phone, diff, choice }) => {
    const from = screen
    const error = main.querySelector('.error')
    const isSame = async (data) => (state
      ? await stateOf(data) === state
      : !data.entries.length && !data.damaged.length && data.untouched)
    if (!await isSame(phone)) return showSafety(session)
    if (from !== screen) return
    const plan = planRestore(diff, choice, phone)
    const answer = ask('restore-confirm')
    main.querySelector('dialog [data-part="plan"]').textContent = [
      plan.added && `Ще се ${plan.added === 1 ? 'добави 1 ден' : `добавят ${plan.added} дни`}.`,
      plan.changed && `Ще се ${plan.changed === 1 ? 'смени 1 ден' : `сменят ${plan.changed} дни`} с текста от резервното копие.`,
      plan.questions && 'Списъкът с въпросите ще се промени, според избора ти.',
    ].filter(Boolean).join(' ')
    if (await answer !== 'yes' || from !== screen) return
    try {
      const latest = await readEntries(session)
      if (from !== screen) return
      if (!await isSame(latest)) return showSafety(session)
      if (saver.unsaved().length || questionSaver.unsaved().length) {
        error.textContent = 'Последното написано още не е запазено. Нищо не е възстановено. Опитай пак.'
        return
      }
      await vault.restore(session, plan)
    } catch (problem) {
      if (problem instanceof vault.DiaryChangedError) return start()
      console.error(problem)
      if (from === screen) error.textContent = 'Възстановяването не стана и нищо не е променено. Опитай пак.'
      return
    }
    restoring = null
    if (from === screen) {
      showDiary(session, ['Възстановено.',
        plan.added && `Добавени дни: ${plan.added}.`,
        plan.changed && `Сменени дни: ${plan.changed}.`,
        plan.questions && 'Въпросите са променени.',
      ].filter(Boolean).join(' '))
    } else if (!openSession) {
      const notice = main.querySelector('[data-action="forgot"]') && main.querySelector('.notice')
      if (notice) notice.textContent = 'Възстановяването завърши.'
    }
  })
}

const PRIVATE_ANSWERS = (count) => countOf(count, 'личен отговор', 'лични отговора')

function showSend(session) {
  return withEntries(session, (data) => {
    show('send', { session })
    onAction('back', () => showSettings(session))
    const part = (name) => main.querySelector(`[data-part="${name}"]`)
    const notice = main.querySelector('.notice')
    const error = main.querySelector('.error')
    const fields = main.querySelector('form').elements
    const buttons = { share: main.querySelector('[data-action="share"]'), save: main.querySelector('[data-action="save"]') }
    const list = part('private').querySelector('ul')
    const problems = data.damaged.length ? `${DAMAGED(data.damaged.length)} Във файла няма да ${data.damaged.length === 1 ? 'влезе' : 'влязат'}.` : ''
    error.textContent = problems

    const week = lastWeek()
    setDate(fields.from, week.from)
    setDate(fields.to, week.to)
    text('week', `${shortDay(week.from)} – ${shortDay(week.to)}`)

    let entries = [] // записите в избрания период
    let hidden = [] // отговорите „Лично“ в тях
    const chosen = new Set() // отбелязаните от тях; живее само докато екранът е отворен

    // Какво не е наред с датите; '' = наред
    function periodProblem() {
      if (fields.period.value !== 'dates') return ''
      if (!fields.from.value || !fields.to.value) return 'Избери двете дати.'
      return fields.from.value > fields.to.value ? 'Първата дата е след втората.' : ''
    }

    function showSummary() {
      const days = selectDays(entries, chosen)
      const left = hidden.length - chosen.size
      text('summary', periodProblem() || [
        days.length
          ? `Във файла ${days.length === 1 ? 'влиза 1 ден' : `влизат ${days.length} дни`}${chosen.size ? `, с ${PRIVATE_ANSWERS(chosen.size)}` : ''}.`
          : 'Засега няма какво да се изпрати за този период.',
        left && `Без ${PRIVATE_ANSWERS(left)}.`,
      ].filter(Boolean).join(' '))
      const { direct } = FORMATS[fields.format.value]
      buttons.share.hidden = !direct
      part('word').hidden = direct
      for (const button of Object.values(buttons)) button.disabled = !days.length
    }

    function showPrivate() {
      const open = fields.private.checked
      part('choose').hidden = !open
      list.replaceChildren(...(open ? hidden : []).map(({ date, answer }) => {
        const item = copyOf('send-answer').firstElementChild
        const box = item.querySelector('input')
        item.querySelector('[data-part="title"]').textContent = dayName(date)
        item.querySelector('[data-part="content"]').append(saidPart(answer))
        box.checked = chosen.has(answer)
        box.addEventListener('change', () => {
          if (box.checked) chosen.add(answer)
          else chosen.delete(answer)
          showSummary()
        })
        return item
      }))
      showSummary()
    }

    // Всяка смяна на периода и всяко изпращане започват без „Лично“
    function startOver() {
      const period = { week, dates: { from: fields.from.value, to: fields.to.value }, all: null }[fields.period.value]
      part('dates').hidden = fields.period.value !== 'dates'
      entries = periodProblem() ? [] : inPeriod(data.entries, period)
      hidden = privateIn(entries)
      chosen.clear()
      fields.private.checked = false
      part('private').hidden = !hidden.length
      const exposed = exposedIn(entries, data.questions).length
      main.querySelector('.warn').textContent = exposed
        ? `Внимание: ${exposed === 1 ? 'влиза 1 стар отговор' : `влизат ${exposed} стари отговора`} на въпрос, който сега е винаги „Лично“. В онзи ден не е отбелязан. Ако не искаш да тръгне, отвори деня и включи „Лично“ под отговора.`
        : ''
      showPrivate()
    }
    startOver()

    const form = main.querySelector('form')
    form.addEventListener('submit', (event) => event.preventDefault())
    // Нов избор: съобщението за предишния файл вече не важи
    form.addEventListener('change', () => {
      notice.textContent = ''
      error.textContent = problems
    })
    for (const field of [...fields.period, fields.from, fields.to]) field.addEventListener('change', startOver)
    for (const field of fields.format) field.addEventListener('change', showSummary)
    fields.private.addEventListener('change', () => {
      chosen.clear()
      showPrivate()
    })
    onAction('all', () => {
      for (const { answer } of hidden) chosen.add(answer)
      showPrivate()
    })

    async function send(give) {
      const from = screen
      const days = selectDays(entries, chosen)
      if (!days.length) return
      const file = makeFile(days, fields.format.value)
      notice.textContent = ''
      error.textContent = problems
      if (chosen.size) {
        const answer = ask('send-private', `${chosen.size === 1 ? 'Влиза' : 'Влизат'} и ${PRIVATE_ANSWERS(chosen.size)}`)
        main.querySelector('dialog [data-part="said"]').append(...hidden
          .filter((item) => chosen.has(item.answer))
          .flatMap(({ date, answer: said }) => {
            const day = document.createElement('p')
            day.className = 'hint'
            day.textContent = dayName(date)
            return [day, saidPart(said)]
          }))
        if (await answer !== 'yes' || from !== screen) return
      }
      const done = await give(file)
      if (from !== screen || !done) return
      startOver()
      scrollTo(0, 0)
    }

    buttons.save.addEventListener('click', () => send((file) => {
      download(file)
      notice.textContent = `Файлът е ${file.name}. Виж дали е при изтеглените файлове на телефона („Изтегляния“). Оттам можеш да го прикачиш във Viber или имейл, или да го прехвърлиш с кабел. ${NOT_THERE}`
      return true
    }))
    buttons.share.addEventListener('click', () => send(async (file) => {
      const from = screen
      try {
        if (!navigator.canShare?.({ files: [file] })) throw new TypeError('canShare')
        await navigator.share({ files: [file] })
        return true
      } catch (problem) {
        // AbortError = прозорецът за избор е затворен, без да се изпрати
        if (problem.name === 'AbortError' || from !== screen) return false
        console.error(problem)
        error.textContent = 'Този браузър не може да подаде файла направо. Натисни „Запази в телефона“ и го прикачи от Viber или имейла.'
        scrollTo(0, 0)
        return false
      }
    }))
  })
}

function showGuide(session) {
  show('guide', { session })
  onAction('back', () => showSettings(session))
}

function openDay(session, date, notice = '') {
  return withEntries(session, (data) => {
    const { entries, blank, questions } = data
    const isThis = (entry) => entry.date === date
    const found = entries.find(isThis)
    const kept = found ?? blank.find(isThis)
    let entry = kept ?? newEntry(date, questions)
    // Смяната на въпросите важи веднага, но само за днес; старите дни пазят своите
    if (kept && date === today()) entry = applyQuestions(kept, questions)
    // Вчера и днес са празни: може би пишеш след полунощ за вчера
    const offerYesterday = date === today()
      && !entries.some((other) => other.date === dayBefore(date))
    showEntry(session, entry, { kept: Boolean(kept), offerYesterday, questions, notice, warning: problemsIn(data),
      damaged: data.damaged,
      reminder: date === today() ? copyReminder(data.lastCopy, entries.length + data.damaged.length > 0) : null })
  })
}

// „Запазено ✓“ в горната лента: след истинско записване и кратка пауза, за да не мига на всяка буква
const savedSign = document.getElementById('saved')
let savedTimer
function hideSaved() {
  clearTimeout(savedTimer)
  savedSign.textContent = ''
}
function showSaved() {
  hideSaved()
  savedTimer = setTimeout(() => {
    // Полето, в което се пише, още има нещо неприето: „Напиши само число“ или въпрос без текст
    const refused = document.activeElement?.closest('section, li')
      ?.querySelector('.warn:not(:empty), [data-part="blank"]:not([hidden]), [data-part="same"]:not([hidden])')
    if (refused || saver.unsaved().length || questionSaver.unsaved().length) return
    savedSign.textContent = 'Запазено ✓'
    savedTimer = setTimeout(hideSaved, 2000)
  }, 600)
}

// Записва и показва горе дали е станало
function autosave(put, warning) {
  const error = main.querySelector('.error')
  let changes = 0
  return async () => {
    const change = ++changes
    hideSaved()
    try {
      await put()
      if (change !== changes) return
      showUnsaved()
      showSaved()
      error.textContent = warning
    } catch (problem) {
      if (problem instanceof vault.DiaryChangedError) {
        forgetUnsaved()
        return start()
      }
      console.error(problem)
      hideSaved()
      showUnsaved()
    }
  }
}

const TYPES = { text: 'текст', score: 'оценка (може и на няколко неща)', amount: 'произволно число' }

function showQuestions(session) {
  return withEntries(session, (data) => {
    const { entries, blank: blankDays, questions } = data
    show('questions', { session })
    const warning = problemsIn(data)
    main.querySelector('.error').textContent = warning
    const list = main.querySelector('.questions')
    const keep = autosave(() => questionSaver.put(session, { id: 'questions', questions }), warning)

    function questionItem(question, index) {
      const item = copyOf('question-item').firstElementChild
      const field = item.querySelector('textarea')
      const blank = item.querySelector('[data-part="blank"]')
      const same = item.querySelector('[data-part="same"]')
      const button = (name) => item.querySelector(`[data-action="${name}"]`)
      item.querySelector('[data-part="number"]').textContent = `Въпрос ${index + 1}`
      item.querySelector('[data-part="type"]').textContent = `Отговор: ${TYPES[question.type]}`
      field.value = question.title

      // Докато полето е празно или повтаря друг въпрос, остава текстът отпреди поправката
      let before = question.title
      field.addEventListener('focus', () => { before = question.title })
      field.addEventListener('input', () => {
        const title = cleanTitle(field.value)
        blank.hidden = title !== ''
        const others = questions.filter((other) => other !== question)
        const repeats = title !== before && isListed(others, { title, type: question.type })
        same.hidden = !repeats
        question.title = repeats ? before : title || before
        keep()
      })
      field.addEventListener('blur', () => {
        blank.hidden = true
        same.hidden = true
        field.value = question.title
      })

      const always = item.querySelector('input[type="checkbox"]')
      always.checked = Boolean(question.private)
      always.addEventListener('change', () => {
        question.private = always.checked
        keep()
        if (!always.checked) return
        // Важи веднага и за днешния запис, дори да е вече попълнен, и за дните без отговор.
        // Изключването не маха нищо от тях.
        const touched = [...entries.filter(({ date }) => date === today()), ...blankDays]
          .filter((entry) => makePrivate(entry, question.id))
        if (touched.length) {
          autosave(() => Promise.all(touched.map((entry) => saver.put(session, entry))), warning)()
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
    const typed = () => ({ title: cleanTitle(titleField.value), type: type.value })
    function addQuestion() {
      questions.push({ id: crypto.randomUUID(), ...typed() })
      form.reset()
      render()
      keep()
    }
    onSubmit(form, async () => {
      const { title } = typed()
      if (!title) throw new InputError('Напиши въпроса.')
      const index = questions.findIndex((question) => isListed([question], typed()))
      if (index >= 0) {
        list.children[index].scrollIntoView({ block: 'center' })
        list.children[index].querySelector('[data-part="exists"]').hidden = false
        throw new InputError('Този въпрос вече го има, със същия вид отговор. Промени текста или избери друг вид.')
      }
      addQuestion()
      list.lastElementChild.scrollIntoView({ block: 'center' })
    })
    // Написаното се добавя и без бутона: при излизане от екрана и при заключване
    form.addEventListener('input', () => {
      for (const mark of list.querySelectorAll('[data-part="exists"]')) mark.hidden = true
    })
    // Въпрос, който вече е в списъка, не се добавя втори път
    onLeave = () => {
      if (typed().title && !isListed(questions, typed())) addQuestion()
    }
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

  if (answer.type === 'amount') {
    amountField(section, answer, keep)
    return section
  }

  fillScale(section.querySelector('.scale'), answer.title, answer, keep)
  listRows(section, answer, keep)
  return section
}

// Произволно число. Докато написаното не е число, остава отговорът отпреди поправката.
function amountField(section, answer, keep) {
  const field = section.querySelector('input')
  const warning = section.querySelector('.warn')
  field.setAttribute('aria-label', answer.title)
  field.value = answer.value === null ? '' : showAmount(answer.value)
  let before = answer.value
  const read = (finished) => {
    const blank = field.value.trim() === ''
    const value = parseAmount(field.value)
    const wrong = !blank && value === null
    warning.textContent = wrong && (finished || !isUnfinished(field.value)) ? 'Напиши само число' : ''
    const next = wrong ? before : value
    if (next === answer.value) return
    answer.value = next
    keep()
  }
  field.addEventListener('focus', () => { before = answer.value })
  field.addEventListener('input', () => read(false))
  field.addEventListener('blur', () => read(true))
  // Цифровата клавиатура на някои телефони няма минус
  section.querySelector('[data-action="sign"]').addEventListener('click', () => {
    field.focus()
    field.value = /^\s*[-−–]/.test(field.value) ? field.value.replace(/^\s*[-−–]\s*/, '') : `-${field.value.replace(/^\s*\+?\s*/, '')}`
    read(false)
  })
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

// Нещата с оценка, по едно на ред. В записа влизат само редовете, в които има нещо.
function listRows(section, answer, keep) {
  const list = section.querySelector('.rows')
  const rows = answer.items.map((row) => ({ ...row }))
  const addBlank = () => rows.push({ text: '', value: null })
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
      render()
      if (filled) changed()
    })
    return item
  }

  const render = () => list.replaceChildren(...rows.map(rowItem))
  render()
  section.querySelector('[data-action="more"]').addEventListener('click', () => {
    // Вече има празен ред накрая: пише се в него, вместо да се трупат празни
    if (!rows.length || isFilled(rows.at(-1))) {
      addBlank()
      list.append(rowItem(rows.at(-1), rows.length - 1))
    }
    list.lastElementChild.querySelector('textarea').focus()
  })
}

// kept: денят вече е в паметта, дори да няма отговор
function showEntry(session, entry, { kept, offerYesterday, questions, notice, warning, reminder, damaged }) {
  show('entry', { session })
  settingsBack = () => openDay(session, entry.date)
  const days = nav.querySelector('[data-action="days"]')
  const form = main.querySelector('form')
  const fields = form.elements
  const error = main.querySelector('.error')
  const remove = main.querySelector('[data-action="delete"]')
  main.querySelector('.notice').textContent = notice
  error.textContent = warning
  offerCleanup(session, { damaged }, (done) => openDay(session, entry.date, done))

  // Тих ред: null = не е време, '' = още няма копие
  const reminderRow = main.querySelector('.reminder')
  reminderRow.hidden = reminder === null
  reminderRow.querySelector('p').textContent = reminder
    ? `Последното резервно копие е от ${shortDay(reminder)}`
    : 'Още няма резервно копие.'
  reminderRow.querySelector('button').addEventListener('click', () => {
    backupBack = () => openDay(session, entry.date)
    showBackup(session)
  })

  const yesterday = main.querySelector('[data-action="yesterday"]')
  const from = entry.date
  yesterday.addEventListener('click', () => openDay(session, dayBefore(from)))

  // Въпроси се добавят и махат само в минал ден; днешният следва списъка от „Въпроси“
  const isPast = () => entry.date < today()
  const answers = main.querySelector('.answers')
  const none = main.querySelector('.none')
  const extra = main.querySelector('[data-part="extra"]')
  const addButton = extra.querySelector('[data-action="add"]')
  const panel = extra.querySelector('[data-part="panel"]')
  const titleField = fields['extra-title']
  const extraError = panel.querySelector('.warn')

  const showPanel = (open) => {
    panel.hidden = !open
    addButton.hidden = open
    titleField.value = ''
    fields['extra-type'].value = 'text'
    extraError.textContent = ''
  }
  const showQuestionTools = () => {
    const empty = entry.answers.length === 0
    none.hidden = isPast() || !empty
    extra.hidden = !isPast()
    extra.querySelector('[data-part="no-questions"]').hidden = !empty
    for (const button of answers.querySelectorAll('[data-action="drop"]')) button.hidden = !isPast()
  }

  // Без отговор денят не е запис: няма какво да се трие и вчера пак се предлага
  const showRecord = () => {
    remove.hidden = !isRecord(entry)
    yesterday.hidden = !offerYesterday || isRecord(entry) || entry.date !== from
  }
  const showDate = () => {
    showRecord()
    const isToday = entry.date === today()
    days.textContent = isToday ? 'Всички дни' : 'Назад'
    setDate(fields.date, entry.date)
    main.querySelector('[data-part="weekday"]').textContent =
      new Intl.DateTimeFormat('bg-BG', { weekday: 'long' }).format(asDate(entry.date))
    showPanel(false)
    showQuestionTools()
  }

  const save = autosave(() => saver.put(session, entry), warning)
  function keep() {
    if (!kept && isEmpty(entry, questions)) return
    kept = true
    showRecord()
    save()
  }

  // Въпрос с отговора му и „Махни въпроса“ под него
  function daySection(answer) {
    const section = answerSection(answer, keep)
    const drop = document.createElement('button')
    drop.type = 'button'
    drop.className = 'drop danger'
    drop.dataset.action = 'drop'
    drop.textContent = 'Махни въпроса'
    drop.addEventListener('click', async () => {
      // Без отговор изчезва веднага; с отговор пита
      if (isAnswered(answer)) {
        const from = screen
        if (await ask('drop-answer', `Да махна ли „${answer.title}“?`) !== 'yes' || from !== screen) return
      }
      entry.answers.splice(entry.answers.indexOf(answer), 1)
      section.remove()
      showQuestionTools()
      keep()
    })
    section.append(drop)
    return section
  }

  function add(question) {
    const section = daySection(addQuestionTo(entry, question))
    answers.append(section)
    showPanel(false)
    showQuestionTools()
    keep()
    section.scrollIntoView({ block: 'nearest' })
  }
  // Връща защо написаното не е добавено; '' = добавено е
  function addTyped() {
    const question = { title: cleanTitle(titleField.value), type: fields['extra-type'].value }
    if (!question.title) return 'Напиши въпроса.'
    if (isListed(entry.answers, question)) {
      return 'Този въпрос вече го има в този ден, със същия вид отговор. Промени текста или избери друг вид.'
    }
    add({ id: crypto.randomUUID(), ...question })
    return ''
  }

  addButton.addEventListener('click', () => {
    showPanel(true)
    const mine = missingFrom(entry, questions)
    panel.querySelector('[data-part="mine"]').hidden = !mine.length
    panel.querySelector('.mine').replaceChildren(...mine.map((question) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = titleOf(question) + kindMark(question, questions)
      button.addEventListener('click', () => add(question))
      return button
    }))
    panel.scrollIntoView({ block: 'nearest' })
  })
  const submitTyped = () => {
    extraError.textContent = addTyped()
  }
  panel.querySelector('[data-action="add-new"]').addEventListener('click', submitTyped)
  titleField.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') submitTyped()
  })
  panel.querySelector('[data-action="add-cancel"]').addEventListener('click', () => showPanel(false))
  // Както във „Въпроси“: написаният нов въпрос се добавя и при излизане, и при заключване
  onLeave = () => {
    if (!panel.hidden && isPast()) addTyped()
  }

  for (const answer of entry.answers) answers.append(daySection(answer))
  showDate()
  none.querySelector('button').addEventListener('click', () => showQuestions(session))

  // Натискане на Enter в полето за дата не бива да презарежда страницата
  form.addEventListener('submit', (event) => event.preventDefault())

  // „Смени“ отваря същия календар като докосването на датата
  main.querySelector('[data-action="date"]').addEventListener('click', (event) => openCalendar(fields.date, event))

  fields.date.addEventListener('change', () => {
    const date = fields.date.value
    if (!date) return showDate()
    if (date === entry.date) return
    withEntries(session, async ({ entries, blank }) => {
      const other = entries.find((item) => item.date === date && item.id !== entry.id)
      if (other) {
        return openDay(session, date, isRecord(entry)
          ? `За тази дата вече има запис и отворих него. Другият остава за ${dayName(entry.date)}`
          : '')
      }
      if (!isRecord(entry)) {
        // Отметките и добавените въпроси остават при своя ден
        if (kept || blank.some((item) => item.date === date)) return openDay(session, date)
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

  days.addEventListener('click', () => leave(() => showDiary(session)))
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
