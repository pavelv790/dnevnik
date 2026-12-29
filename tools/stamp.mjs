import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DOCS, version } from './version.mjs'

const file = join(DOCS, 'sw.js')
const text = readFileSync(file, 'utf8')
writeFileSync(file, text.replace(/const VERSION = '[^']*'/, `const VERSION = '${version()}'`))
