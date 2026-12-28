import { mkdirSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

const outputDirectory = new URL('../public/icons/', import.meta.url)
mkdirSync(outputDirectory, { recursive: true })

const background = [36, 122, 105]
const foreground = [245, 248, 247]

const hexagon = [
  [20, 3.5],
  [36.5, 13],
  [36.5, 27],
  [20, 36.5],
  [3.5, 27],
  [3.5, 13],
]

function distanceToSegment(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax
  const dy = by - ay
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared
    ? Math.max(
        0,
        Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared),
      )
    : 0
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

function distanceToHexagon(px, py) {
  let minimum = Infinity
  for (let index = 0; index < hexagon.length; index++) {
    const start = hexagon[index]
    const end = hexagon[(index + 1) % hexagon.length]
    minimum = Math.min(minimum, distanceToSegment(px, py, start, end))
  }
  return minimum
}

function isMark(vx, vy) {
  // Outline hexagon and plus, matching the application brand mark.
  if (distanceToHexagon(vx, vy) <= 1) return true
  if (distanceToSegment(vx, vy, [13, 20], [27, 20]) <= 1) return true
  if (distanceToSegment(vx, vy, [20, 13], [20, 27]) <= 1) return true
  return Math.hypot(vx - 20, vy - 20) <= 3
}

function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const checksum = Buffer.alloc(4)
  checksum.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, checksum])
}

function encodePng(size, rgba) {
  const signature = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ])
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8 // bit depth
  header[9] = 6 // RGBA
  const rows = []
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 4)
    row[0] = 0 // no filter
    rgba.copy(row, 1, y * size * 4, (y + 1) * size * 4)
    rows.push(row)
  }
  return Buffer.concat([
    signature,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(rows), { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function renderIcon(size, markScale) {
  const rgba = Buffer.alloc(size * size * 4)
  const samples = 4
  const totalSamples = samples * samples
  const scale = (size * markScale) / 40
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let markCoverage = 0
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const px = x + (sx + 0.5) / samples
          const py = y + (sy + 0.5) / samples
          const vx = (px - size / 2) / scale + 20
          const vy = (py - size / 2) / scale + 20
          if (isMark(vx, vy)) markCoverage += 1
        }
      }
      const alpha = markCoverage / totalSamples
      const offset = (y * size + x) * 4
      for (let channel = 0; channel < 3; channel++) {
        rgba[offset + channel] = Math.round(
          background[channel] * (1 - alpha) + foreground[channel] * alpha,
        )
      }
      rgba[offset + 3] = 255
    }
  }
  return encodePng(size, rgba)
}

const icons = [
  { file: 'icon-192.png', size: 192, markScale: 0.86 },
  { file: 'icon-512.png', size: 512, markScale: 0.86 },
  { file: 'icon-maskable-512.png', size: 512, markScale: 0.7 },
  { file: 'apple-touch-icon.png', size: 180, markScale: 0.86 },
]

for (const icon of icons) {
  writeFileSync(
    new URL(icon.file, outputDirectory),
    renderIcon(icon.size, icon.markScale),
  )
}
console.log(`Generated ${icons.length} icons in public/icons/.`)
