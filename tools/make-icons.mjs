// Прави PNG иконите от tools/icon*.svg с инсталирания Edge (без външни библиотеки).
// Нова рисунка = НОВИ имена на PNG файловете: Chrome не забелязва сменена картинка под старо име.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const EDGE = process.env.EDGE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const temp = mkdtempSync(join(tmpdir(), 'dnevnik-icons-'))

// В maskable рисунката е по-дребна: телефонът изрязва ъглите
for (const [name, source, size] of [
  ['diary-192', 'icon.svg', 192],
  ['diary-512', 'icon.svg', 512],
  ['diary-maskable-512', 'icon-maskable.svg', 512],
]) {
  const svg = readFileSync(new URL(source, import.meta.url), 'utf8')
  const page = join(temp, `${name}.html`)
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`)
  execFileSync(EDGE, [
    '--headless', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
    `--user-data-dir=${join(temp, 'profile')}`, `--window-size=${size},${size}`,
    `--screenshot=${fileURLToPath(new URL(`../docs/icons/${name}.png`, import.meta.url))}`,
    pathToFileURL(page).href,
  ], { stdio: 'ignore' })
}
rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
