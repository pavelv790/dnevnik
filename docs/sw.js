// Пази файловете на приложението в телефона, за да се отваря без интернет.
// VERSION се записва от `npm run stamp`, не се пише на ръка.
const VERSION = '638d1c3c7eca'
const PREFIX = 'dnevnik-'
const CACHE = PREFIX + VERSION
const FILES = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'backup.js',
  'chart.js',
  'draft.js',
  'release.js',
  'search.js',
  'send.js',
  'vault.js',
  'manifest.webmanifest',
  'icons/diary-192.png',
  'icons/diary-512.png',
  'icons/diary-maskable-512.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))),
  )
})

// Трие само старите копия на този дневник: адресът може да е общ с други приложения
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE)
        .map((key) => caches.delete(key)),
    )),
  )
})

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return
  event.respondWith(
    caches.open(CACHE)
      .then((cache) => cache.match(event.request, { ignoreSearch: true }))
      .then((saved) => saved || fetch(event.request)),
  )
})
