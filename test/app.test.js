import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { appFiles, DOCS, version } from '../tools/version.mjs'

const read = (file) => readFileSync(join(DOCS, file), 'utf8')
const sw = read('sw.js')
const cached = [...sw.match(/const FILES = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)]
  .map((match) => match[1])

test('всеки файл на приложението се пази за работа без интернет', () => {
  assert.deepEqual(cached.filter((file) => file !== './').sort(), appFiles())
})

test('версията в sw.js отговаря на файловете (иначе: npm run stamp)', () => {
  assert.equal(sw.match(/const VERSION = '([^']*)'/)[1], version())
})

test('иконите от manifest съществуват и са с обявения размер', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'))
  for (const icon of manifest.icons) {
    const data = readFileSync(join(DOCS, icon.src))
    assert.equal(`${data.readUInt32BE(16)}x${data.readUInt32BE(20)}`, icon.sizes)
  }
})

test('всички адреси са относителни (сайтът е в подпапка на github.io)', () => {
  for (const file of ['index.html', 'manifest.webmanifest', 'sw.js', 'app.js', 'backup.js', 'chart.js', 'vault.js', 'draft.js', 'release.js', 'send.js']) {
    assert.doesNotMatch(read(file), /(href=|src=|"src": |register\()["']\//, file)
  }
})
