import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const script = join(process.cwd(), 'scripts', 'check-dependency-health.mjs')

const project = (allowlist) => {
  const root = mkdtempSync(join(tmpdir(), 'dependency-health-'))
  mkdirSync(join(root, 'scripts'))
  copyFileSync(script, join(root, 'scripts', 'check-dependency-health.mjs'))
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.0.0', dependencies: {}, devDependencies: {} }))
  writeFileSync(
    join(root, 'package-lock.json'),
    JSON.stringify({ name: 'fixture', version: '1.0.0', lockfileVersion: 3, requires: true, packages: { '': { name: 'fixture', version: '1.0.0' } } }),
  )
  writeFileSync(join(root, 'dependency-allowlist.json'), JSON.stringify(allowlist))
  return root
}

const run = (root) => {
  try {
    return { code: 0, output: execFileSync('node', [join(root, 'scripts', 'check-dependency-health.mjs')], { cwd: root, encoding: 'utf8', stdio: 'pipe' }) }
  } catch (error) {
    return { code: error.status, output: `${error.stdout}${error.stderr}` }
  }
}

describe('check-dependency-health', () => {
  it('passes for a project with nothing to flag', () => {
    const result = run(project({ stale: {}, duplicates: {} }))
    expect(result.code).toBe(0)
    expect(result.output).toContain('Dependency health check passed')
  })

  it('fails on allowlist entries without a reason or for removed packages', () => {
    const result = run(project({ stale: { 'left-pad': '' }, duplicates: { semver: 'Two majors needed' } }))
    expect(result.code).toBe(1)
    expect(result.output).toContain('"stale.left-pad" needs a reason.')
    expect(result.output).toContain('"stale.left-pad" is not in package.json any more.')
    expect(result.output).toContain('"duplicates.semver" is no longer duplicated.')
  })
})
