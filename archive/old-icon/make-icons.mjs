// ОСТАРЯЛО (30.12.2026): рисуваше първата икона (тетрадка). Не се пуска; новата е в tools/make-icons.mjs.
// Рисува иконите (тетрадка) без външни библиотеки
import { writeFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'

const BG = [47, 72, 88]
const PAGE = [247, 244, 238]
const SPINE = [224, 159, 62]
const LINE = [150, 165, 176]

// Правоъгълници в част от размера: x1, y1, x2, y2, цвят
const SHAPES = [
  [0.27, 0.2, 0.75, 0.8, PAGE],
  [0.27, 0.2, 0.37, 0.8, SPINE],
  [0.44, 0.34, 0.68, 0.37, LINE],
  [0.44, 0.47, 0.68, 0.5, LINE],
  [0.44, 0.6, 0.6, 0.63, LINE],
]

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data])
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc32(body), out.length - 4)
  return out
}

function png(size) {
  const raw = Buffer.alloc(size * (size * 3 + 1))
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let color = BG
      for (const [x1, y1, x2, y2, c] of SHAPES) {
        if (x >= x1 * size && x < x2 * size && y >= y1 * size && y < y2 * size) color = c
      }
      raw.set(color, y * (size * 3 + 1) + 1 + x * 3)
    }
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(size, 0)
  head.writeUInt32BE(size, 4)
  head.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// Фигурата е в средните 80%, затова същата картинка става и за maskable
for (const [name, size] of [['icon-192', 192], ['icon-512', 512], ['icon-maskable-512', 512]]) {
  writeFileSync(new URL(`../docs/icons/${name}.png`, import.meta.url), png(size))
}
