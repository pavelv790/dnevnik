import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findInEntry, searchPattern } from '../docs/search.js'

// Измислени записи
const written = (text, isPrivate = false) => ({ type: 'text', title: 'Как мина?', text, private: isPrivate })
const find = (answers, query) => findInEntry({ answers }, searchPattern(query))
const lines = (hits) => hits.map(({ before, match, after }) => `${before}[${match}]${after}`)

test('по 5 думи преди и след намереното, с многоточие при отрязване', () => {
  const text = 'днес сутринта бях доста уморен но после отидох на разходка с Мария в парка говорихме дълго за лятото'
  assert.deepEqual(lines(find([written(text)], 'мар')),
    ['…после отидох на разходка с [Мар]ия в парка говорихме дълго за…'])
})

test('кратък текст се вижда целият; новите редове стават интервали', () => {
  assert.deepEqual(lines(find([written('  Видях\nМария.  ')], 'МАРИЯ')), ['Видях [Мария].'])
  assert.deepEqual(lines(find([written('а б в г д Мария е ж з и к')], 'Мария')), ['а б в г д [Мария] е ж з и к'])
})

test('част от дума намира, също в средата ѝ', () => {
  assert.deepEqual(lines(find([written('разходка')], 'ход')), ['раз[ход]ка'])
})

test('всяко срещане се показва, без ограничение; личното се отбелязва', () => {
  const hits = find([written('ура '.repeat(50)), written('ура', true)], 'ура')
  assert.equal(hits.length, 51)
  assert.equal(hits.filter((hit) => hit.private).length, 1)
})

test('търси в нещата от списъците, но не във въпросите и числата', () => {
  const answers = [
    { type: 'list', title: 'Кое ми даде сили 7?', items: [{ text: 'гора', value: 7 }, { text: '', value: 7 }], private: false },
    { type: 'number', title: 'Настроение 7', value: 7, private: false },
  ]
  assert.deepEqual(lines(find(answers, 'гор')), ['[гор]а'])
  assert.deepEqual(find(answers, '7'), [])
  assert.deepEqual(find(answers, 'сили'), [])
})

test('знаците се търсят буквално; няколко думи се търсят заедно; празно не търси', () => {
  assert.deepEqual(lines(find([written('струва 5 лв. (или +1)')], '(или +1)')), ['струва 5 лв. [(или +1)]'])
  assert.deepEqual(find([written('лвx')], 'лв.'), [])
  assert.deepEqual(lines(find([written('на  разходка')], ' на разходка ')), ['[на разходка]'])
  assert.equal(searchPattern('   '), null)
})

test('намира и нещата под оценката', () => {
  const score = { type: 'score', title: 'Настроение?', value: 7, items: [{ text: 'разходка в парка', value: 8 }], private: true }
  assert.deepEqual(lines(find([score], 'парк')), ['разходка в [парк]а'])
  assert.deepEqual(find([score], '8'), [])
})
