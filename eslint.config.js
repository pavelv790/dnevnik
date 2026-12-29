import js from '@eslint/js'
import globals from 'globals'

export default [
  js.configs.recommended,
  { files: ['docs/app.js'], languageOptions: { globals: globals.browser } },
  { files: ['docs/sw.js'], languageOptions: { globals: globals.serviceworker } },
  { files: ['tools/**', 'test/**', 'eslint.config.js'], languageOptions: { globals: globals.node } },
]
