import { existsSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'

const dist = resolve('dist')
const failures = []
const checks = []

function check(condition, message) {
  if (condition) checks.push(message)
  else failures.push(message)
}

function read(path) {
  return readFileSync(resolve(dist, path), 'utf8')
}

function pngDimensions(buffer) {
  const signature = '89504e470d0a1a0a'
  if (buffer.subarray(0, 8).toString('hex') !== signature) return null
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  }
}

const manifestPath = 'manifest.webmanifest'
check(existsSync(resolve(dist, manifestPath)), 'manifest.webmanifest exists')
if (existsSync(resolve(dist, manifestPath))) {
  const manifest = JSON.parse(read(manifestPath))
  check(Boolean(manifest.name), 'manifest has name')
  check(Boolean(manifest.short_name), 'manifest has short_name')
  check(manifest.display === 'standalone', 'manifest display is standalone')
  check(Boolean(manifest.theme_color), 'manifest has theme_color')
  check(Boolean(manifest.background_color), 'manifest has background_color')
  check(Array.isArray(manifest.icons), 'manifest lists icons')

  const manifestUrl = new URL(
    '/beagle-tracker/manifest.webmanifest',
    'https://example.test',
  )
  const start = new URL(manifest.start_url, manifestUrl)
  const scope = new URL(manifest.scope ?? manifest.start_url, manifestUrl)
  check(
    start.pathname === '/beagle-tracker/' &&
      scope.pathname === '/beagle-tracker/',
    'manifest start_url and scope resolve to the GitHub Pages base path',
  )

  const requiredSizes = [
    { width: 192, height: 192, purpose: 'any' },
    { width: 512, height: 512, purpose: 'any' },
    { width: 512, height: 512, purpose: 'maskable' },
  ]
  const icons = Array.isArray(manifest.icons) ? manifest.icons : []
  for (const required of requiredSizes) {
    const icon = icons.find((item) => {
      const [width, height] = String(item.sizes ?? '')
        .split('x')
        .map(Number)
      return (
        width === required.width &&
        height === required.height &&
        String(item.purpose ?? 'any')
          .split(/\s+/)
          .includes(required.purpose)
      )
    })
    check(
      Boolean(icon),
      `manifest has ${required.width}x${required.height} ${required.purpose} icon`,
    )
    if (!icon) continue
    const iconPath = resolve(dist, icon.src.replace(/^\//, ''))
    check(existsSync(iconPath), `icon exists: ${icon.src}`)
    if (existsSync(iconPath)) {
      const dimensions = pngDimensions(readFileSync(iconPath))
      check(
        dimensions?.width === required.width &&
          dimensions?.height === required.height,
        `icon dimensions match manifest: ${icon.src}`,
      )
      check(
        statSync(iconPath).size > 500,
        `icon is not blank/empty: ${icon.src}`,
      )
    }
  }
}

const html = read('index.html')
check(
  html.includes('rel="manifest"') &&
    html.includes('/beagle-tracker/manifest.webmanifest'),
  'index.html links the base-path manifest',
)
check(
  html.includes('/beagle-tracker/icons/apple-touch-icon.png'),
  'index.html links the base-path apple touch icon',
)

const swPath = 'sw.js'
check(existsSync(resolve(dist, swPath)), 'sw.js exists')
if (existsSync(resolve(dist, swPath))) {
  const sw = read(swPath)
  const entries = Array.from(
    sw.matchAll(/\{url:"([^"]+)",revision:(?:null|"[^"]*")\}/g),
    (match) => match[1],
  )
  check(entries.length > 0, 'sw.js contains a precache manifest')
  const uniqueEntries = [...new Set(entries)]
  check(
    uniqueEntries.length === entries.length,
    'sw.js precache manifest has no duplicate entries',
  )

  const allowlist = [
    /^index\.html$/,
    /^assets\/[^/]+\.(?:js|css)$/,
    /^config\/tags\.yaml$/,
    /^manifest\.webmanifest$/,
    /^favicon\.svg$/,
    /^icons\/[^/]+\.png$/,
  ]
  const disallowed = uniqueEntries.filter(
    (entry) =>
      /^https?:\/\//i.test(entry) ||
      !allowlist.some((pattern) => pattern.test(entry)),
  )
  check(
    disallowed.length === 0,
    `precache entries are limited to the public app-shell allowlist${
      disallowed.length ? ` (found: ${disallowed.join(', ')})` : ''
    }`,
  )
  for (const expected of [
    'index.html',
    'config/tags.yaml',
    'manifest.webmanifest',
    'favicon.svg',
  ]) {
    check(
      uniqueEntries.includes(expected),
      `sw.js precaches required public file: ${expected}`,
    )
  }
  check(
    uniqueEntries.some((entry) => /^assets\/[^/]+\.js$/.test(entry)) &&
      uniqueEntries.some((entry) => /^assets\/[^/]+\.css$/.test(entry)),
    'sw.js precaches application JavaScript and CSS',
  )
  for (const entry of uniqueEntries) {
    const filePath = resolve(dist, entry)
    check(existsSync(filePath), `precached file exists in dist: ${entry}`)
  }
  check(
    sw.includes('SKIP_WAITING') && sw.includes('addEventListener("message"'),
    'sw.js waits for an explicit SKIP_WAITING message before activating updates',
  )
  check(
    sw.includes('clients.claim()'),
    'sw.js claims clients after safe activation',
  )
  check(
    !/["']data:/.test(uniqueEntries.join('\n')),
    'sw.js does not precache inline/data URLs',
  )
}

check(
  existsSync(resolve(dist, 'config/tags.yaml')),
  'public tag configuration is emitted in the build',
)
check(
  read('config/tags.yaml') ===
    readFileSync(resolve('config/tags.yaml'), 'utf8'),
  'built public tag configuration matches config/tags.yaml',
)

for (const line of checks) console.log(`PASS ${line}`)
for (const line of failures) console.error(`FAIL ${line}`)
if (failures.length) {
  console.error(
    `\nPWA build verification failed (${failures.length} issue(s)).`,
  )
  process.exit(1)
}
console.log(`\nPWA build verification passed (${checks.length} checks).`)
