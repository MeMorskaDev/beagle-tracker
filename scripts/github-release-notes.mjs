import { readFileSync, writeFileSync } from 'node:fs'

const tag = process.argv[2]
const outputPath = process.argv[3]

function fail(message) {
  console.error(message)
  process.exit(1)
}

if (!tag || !/^v\d+\.\d+\.\d+$/.test(tag)) {
  fail('Usage: node scripts/github-release-notes.mjs vX.Y.Z [output-file]')
}

const version = tag.slice(1)
const packageJson = JSON.parse(readFileSync('package.json', 'utf8'))
if (packageJson.version !== version) {
  fail(`Tag ${tag} does not match package.json version ${packageJson.version}.`)
}

const notes = readFileSync('docs/release-notes.md', 'utf8')
const lines = notes.split(/\r?\n/)
const start = lines.findIndex((line) =>
  line.startsWith(`## Version ${version} `),
)
if (start === -1) {
  fail(`No release notes section found for Version ${version}.`)
}
const nextHeading = lines.findIndex(
  (line, index) => index > start && line.startsWith('## Version '),
)
const section = lines
  .slice(start, nextHeading === -1 ? lines.length : nextHeading)
  .join('\n')
  .trimEnd()

const releaseNotes = `# Beagle ${tag}\n\n${section}\n`
if (outputPath) {
  writeFileSync(outputPath, releaseNotes)
} else {
  process.stdout.write(releaseNotes)
}
