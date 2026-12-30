// Записва версията след промяна в docs/: отпечатъка в sw.js и номера, който се вижда в „Настройки“.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DOCS, version } from './version.mjs'

const file = join(DOCS, 'sw.js')
const text = readFileSync(file, 'utf8')

// Номерът в последния commit; 0, ако там още няма номер
function committedRelease() {
  const show = (path) => execFileSync('git', ['show', path], { cwd: DOCS, encoding: 'utf8' })
  if (!execFileSync('git', ['ls-tree', 'HEAD', 'release.js'], { cwd: DOCS, encoding: 'utf8' })) return 0
  return Number(show('HEAD:./release.js').match(/RELEASE = (\d+)/)[1])
}

if (!text.includes(`const VERSION = '${version()}'`)) {
  // Един номер на commit, колкото и пъти да се пусне преди него
  writeFileSync(join(DOCS, 'release.js'),
    `// Записва се от \`npm run stamp\`, не се пише на ръка.\nexport const RELEASE = ${committedRelease() + 1}\n`)
  writeFileSync(file, text.replace(/const VERSION = '[^']*'/, `const VERSION = '${version()}'`))
}
