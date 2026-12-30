import js from '@eslint/js'
import globals from 'globals'

export default [
  js.configs.recommended,
  { files: ['docs/app.js', 'docs/backup.js', 'docs/chart.js', 'docs/draft.js', 'docs/release.js', 'docs/send.js', 'docs/vault.js'], languageOptions: { globals: globals.browser } },
  { files: ['docs/sw.js'], languageOptions: { globals: globals.serviceworker } },
  { files: ['tools/**', 'test/**', 'archive/**', 'eslint.config.js'], languageOptions: { globals: globals.node } },
  { files: ['test/vault.test.js'], languageOptions: { globals: { indexedDB: 'readonly' } } },
]
