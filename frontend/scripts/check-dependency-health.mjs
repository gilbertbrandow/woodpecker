import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'

const STALE_AFTER_MONTHS = 18
const REGISTRY = 'https://registry.npmjs.org'
const CONCURRENT_REQUESTS = 8

const frontendDir = new URL('..', import.meta.url)
const readJson = async (path) => JSON.parse(await readFile(new URL(path, frontendDir), 'utf8'))

const manifest = await readJson('package.json')
const allowlist = await readJson('dependency-allowlist.json')
const allowedStale = allowlist.stale ?? {}
const allowedDuplicates = allowlist.duplicates ?? {}

const declared = Object.entries({ ...manifest.dependencies, ...manifest.devDependencies }).map(([name, range]) => ({
  name,
  registryName: range.startsWith('npm:') ? range.slice('npm:'.length).replace(/@[^@/]*$/, '') : name,
}))
const declaredNames = new Set(declared.flatMap(({ name, registryName }) => [name, registryName]))

const problems = []

for (const [section, entries] of [['stale', allowedStale], ['duplicates', allowedDuplicates]]) {
  for (const [name, reason] of Object.entries(entries)) {
    if (typeof reason !== 'string' || reason.trim() === '') {
      problems.push(`dependency-allowlist.json: "${section}.${name}" needs a reason.`)
    }
  }
}

for (const name of Object.keys(allowedStale)) {
  if (!declaredNames.has(name)) {
    problems.push(`dependency-allowlist.json: "stale.${name}" is not in package.json any more. Remove the entry.`)
  }
}

const cutoff = new Date()
cutoff.setMonth(cutoff.getMonth() - STALE_AFTER_MONTHS)

const lastStableRelease = async (registryName) => {
  const response = await fetch(`${REGISTRY}/${registryName.replaceAll('/', '%2F')}`)
  if (!response.ok) throw new Error(`${registryName}: registry answered ${response.status}`)
  const { time } = await response.json()
  return Object.entries(time)
    .filter(([version]) => /^\d+\.\d+\.\d+$/.test(version))
    .map(([, published]) => new Date(published))
    .reduce((latest, published) => (published > latest ? published : latest), new Date(0))
}

const unchecked = declared.filter(({ name, registryName }) => !(name in allowedStale) && !(registryName in allowedStale))
const releases = []
for (let start = 0; start < unchecked.length; start += CONCURRENT_REQUESTS) {
  const batch = unchecked.slice(start, start + CONCURRENT_REQUESTS)
  releases.push(...(await Promise.all(batch.map(async (dep) => ({ ...dep, released: await lastStableRelease(dep.registryName) })))))
}

for (const { name, released } of releases) {
  if (released < cutoff) {
    problems.push(
      `${name}: no stable release since ${released.toISOString().slice(0, 10)}, more than ${STALE_AFTER_MONTHS} months ago. ` +
        'Update or replace it, or add it to "stale" in dependency-allowlist.json with a reason.',
    )
  }
}

const dedupePlan = JSON.parse(
  execFileSync('npm', ['find-dupes', '--json', '--no-audit', '--no-fund', '--loglevel', 'warn'], {
    cwd: frontendDir,
    encoding: 'utf8',
  }),
)
const duplicated = new Set([...(dedupePlan.remove ?? []), ...(dedupePlan.change ?? [])].map(({ name }) => name))
for (const name of duplicated) {
  if (!(name in allowedDuplicates)) {
    problems.push(`${name}: installed more than once where one version would do. Run \`npm dedupe\` and commit package-lock.json.`)
  }
}
for (const name of Object.keys(allowedDuplicates)) {
  if (!duplicated.has(name)) {
    problems.push(`dependency-allowlist.json: "duplicates.${name}" is no longer duplicated. Remove the entry.`)
  }
}

if (problems.length > 0) {
  console.error(`Dependency health check failed:\n\n${problems.map((problem) => `- ${problem}`).join('\n')}`)
  process.exit(1)
}

console.log(`Dependency health check passed: ${declared.length} dependencies, none stale or duplicated.`)
