import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { relative, resolve, sep } from 'node:path'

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

function listFiles(directory) {
  const files = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name)
    if (entry.isDirectory()) files.push(...listFiles(path))
    else files.push(path)
  }
  return files
}

const expectedPolicy = readFileSync(
  resolve('config/content-security-policy.txt'),
  'utf8',
).trim()

check(existsSync(dist), 'dist build output exists')
if (!existsSync(dist)) {
  console.error('Release build verification failed: run npm run build first.')
  process.exit(1)
}

const files = listFiles(dist).map((path) => ({
  path,
  relative: relative(dist, path).split(sep).join('/'),
}))
const totalBytes = files.reduce(
  (sum, file) => sum + statSync(file.path).size,
  0,
)

const allowlist = [
  /^index\.html$/,
  /^sw\.js$/,
  /^manifest\.webmanifest$/,
  /^favicon\.svg$/,
  /^config\/tags\.yaml$/,
  /^icons\/[a-z0-9-]+\.png$/i,
  /^assets\/[a-zA-Z0-9_-]+\.(?:js|css)$/,
]
const unexpected = files
  .map((file) => file.relative)
  .filter((path) => !allowlist.some((pattern) => pattern.test(path)))
check(
  unexpected.length === 0,
  `dist contains only allowlisted public build files${
    unexpected.length ? ` (unexpected: ${unexpected.join(', ')})` : ''
  }`,
)
check(
  !files.some((file) => file.relative.endsWith('.map')),
  'dist contains no source maps',
)
check(
  !files.some((file) =>
    /(?:^|\/)(?:\.env|.*\.(?:pem|key|p12|log))$/i.test(file.relative),
  ),
  'dist contains no environment, key or log files',
)

const indexHtml = read('index.html')
const cspMetaPattern =
  /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"\s*\/?>/i
const cspMatch = indexHtml.match(cspMetaPattern)
check(Boolean(cspMatch), 'index.html contains a meta Content-Security-Policy')
const builtPolicy = cspMatch?.[1] ?? ''
check(
  builtPolicy === expectedPolicy,
  'built Content-Security-Policy matches config/content-security-policy.txt',
)

const directives = new Map(
  builtPolicy
    .split(';')
    .map((directive) => directive.trim())
    .filter(Boolean)
    .map((directive) => {
      const [name, ...sources] = directive.split(/\s+/)
      return [name, sources]
    }),
)
function directiveIs(name, expectedSources) {
  const sources = directives.get(name)
  return (
    Array.isArray(sources) &&
    sources.length === expectedSources.length &&
    expectedSources.every((source) => sources.includes(source))
  )
}
for (const [name, sources] of [
  ['default-src', ["'self'"]],
  ['script-src', ["'self'"]],
  ['style-src', ["'self'"]],
  ['img-src', ["'self'"]],
  ['font-src', ["'self'"]],
  ['connect-src', ["'self'"]],
  ['worker-src', ["'self'"]],
  ['manifest-src', ["'self'"]],
  ['object-src', ["'none'"]],
  ['base-uri', ["'self'"]],
  ['form-action', ["'self'"]],
]) {
  check(
    directiveIs(name, sources),
    `CSP ${name} is exactly ${sources.join(' ')}`,
  )
}
check(
  !/unsafe-eval|unsafe-inline|\*|\bhttps?:|\bws:/i.test(builtPolicy),
  'CSP contains no unsafe-eval, unsafe-inline, wildcard or remote sources',
)
const cspIndex = indexHtml.search(cspMetaPattern)
const firstResourceIndex = indexHtml.search(/<(?:script|link)\b/i)
check(
  cspIndex >= 0 && (firstResourceIndex === -1 || cspIndex < firstResourceIndex),
  'CSP meta appears before the first script or stylesheet link',
)
const scriptTags = indexHtml.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) ?? []
check(
  scriptTags.every(
    (tag) =>
      /\bsrc="\/beagle-tracker\/assets\/[^"]+\.js"/.test(tag) &&
      /<\/script>$/i.test(tag) &&
      tag
        .replace(/<script\b[^>]*>/i, '')
        .replace(/<\/script>$/i, '')
        .trim() === '',
  ),
  'index.html loads only external base-path module scripts with no inline code',
)
check(
  !/\son[a-z]+\s*=/i.test(indexHtml),
  'index.html contains no inline event handlers',
)
check(
  !/style\s*=/i.test(indexHtml),
  'index.html contains no inline style attributes',
)
check(
  !/<(?:link|script|img|iframe)\b[^>]*(?:href|src)="https?:\/\//i.test(
    indexHtml,
  ),
  'index.html references no remote scripts, stylesheets or images',
)

check(
  read('config/tags.yaml') ===
    readFileSync(resolve('config/tags.yaml'), 'utf8'),
  'built public tag configuration matches config/tags.yaml',
)

const textExtensions = /\.(?:html|js|css|json|yaml|svg|webmanifest)$/i
const forbiddenContent = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{36}\b/,
  /Synthetic confidential note/,
  /Synthetic offline cache secret note/,
  /Synthetic backup secret note/,
  /Synthetic recovery note/,
  /synthetic-offline-backup-password/,
  /synthetic-backup-password/,
  /SourceMappingURL=/,
]
for (const file of files) {
  if (!textExtensions.test(file.relative)) continue
  const text = readFileSync(file.path, 'utf8')
  for (const pattern of forbiddenContent) {
    check(
      !pattern.test(text),
      `dist/${file.relative} contains no forbidden secret/test content (${pattern.source})`,
    )
  }
}

for (const line of checks) console.log(`PASS ${line}`)
for (const line of failures) console.error(`FAIL ${line}`)
if (failures.length) {
  console.error(
    `\nRelease build verification failed (${failures.length} issue(s)).`,
  )
  process.exit(1)
}
console.log(
  `\nRelease build verification passed (${checks.length} checks; ${files.length} files, ${(totalBytes / 1024).toFixed(1)} KiB).`,
)
