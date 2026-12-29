import * as vault from './vault.js'

const main = document.querySelector('main')
const NAMES = {
  pin: { field: 'ПИН', fresh: 'Нов ПИН', current: 'Сегашен ПИН', forgot: 'Забравих ПИН-а', wrong: 'Грешен ПИН.' },
  password: { field: 'Парола', fresh: 'Нова парола', current: 'Сегашна парола', forgot: 'Забравих паролата', wrong: 'Грешна парола.' },
}

let lock // заключването, както е записано в телефона; undefined = още няма дневник
let locksOnLeave = false

class InputError extends Error {}

function showToday() {
  document.getElementById('today').textContent = new Intl.DateTimeFormat('bg-BG', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(new Date())
}

// Сменя екрана. Старият изчезва изцяло, заедно с всичко написано в него.
function show(name, { lockOnLeave = true } = {}) {
  main.replaceChildren(document.getElementById(name).content.cloneNode(true))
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
  const secrets = [...form.querySelectorAll('input[type="password"]')]
  form.elements.reveal.addEventListener('change', (event) => {
    for (const input of secrets) input.type = event.target.checked ? 'text' : 'password'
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
    return () => showDiary(session)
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

function askNoQuestion() {
  main.append(document.getElementById('no-question').content.cloneNode(true))
  const dialog = main.querySelector('dialog')
  return new Promise((resolve) => {
    onAction('yes', () => { dialog.close('yes') })
    onAction('no', () => dialog.close('no'))
    dialog.addEventListener('close', () => {
      const yes = dialog.returnValue === 'yes'
      dialog.remove()
      resolve(yes)
    })
    dialog.showModal()
  })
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
  show('lock-form', { lockOnLeave: mode !== 'create' })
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
    if (!choice.question && (mode === 'create' || lock.question) && !await askNoQuestion()) return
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
    return () => showDiary(result.session, notice)
  })
}

function showDiary(session, notice = '') {
  if (document.hidden) return showLocked(notice)
  show('diary')
  main.querySelector('.notice').textContent = notice
  onAction('change', () => showLockForm('change', undefined, session))
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && locksOnLeave) showLocked()
  // Приложението може да стои отворено през полунощ
  showToday()
})

showToday()
start()

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js')
}
