import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const script = join(process.cwd(), 'scripts', 'check-bundle-size.mjs')

const makeDist = (root, name, entrySize) => {
  const dist = join(root, name)
  mkdirSync(join(dist, 'assets'), { recursive: true })
  writeFileSync(join(dist, 'index.html'), '<script type="module" crossorigin src="/assets/index-abc.js"></script>')
  writeFileSync(join(dist, 'assets', 'index-abc.js'), Array.from({ length: entrySize }, (_, i) => `const v${i}=${i};`).join(''))
  writeFileSync(join(dist, 'assets', 'chart-def.js'), 'export const chart = 1;')
  writeFileSync(join(dist, 'assets', 'index-abc.css'), 'body{color:red}')
  writeFileSync(join(dist, 'assets', 'index-abc.js.map'), 'x'.repeat(100000))
  return dist
}

const run = (args) => {
  try {
    return { code: 0, output: execFileSync('node', [script, ...args], { encoding: 'utf8', stdio: 'pipe' }) }
  } catch (error) {
    return { code: error.status, output: error.stdout }
  }
}

describe('check-bundle-size', () => {
  const root = mkdtempSync(join(tmpdir(), 'bundle-size-'))
  const head = makeDist(root, 'head', 20000)
  const base = makeDist(root, 'base', 10000)
  const budget = (entry) => {
    const path = join(root, `budget-${entry}.json`)
    writeFileSync(path, JSON.stringify({ entryJsGzipKb: entry, totalJsGzipKb: 1000, totalCssGzipKb: 10 }))
    return path
  }

  it('passes within budget and ignores source maps', () => {
    const result = run(['--dist', head, '--budget', budget(1000)])
    expect(result.code).toBe(0)
    expect(result.output).toContain('Within budget.')
  })

  it('fails over budget and names the metric', () => {
    const result = run(['--dist', head, '--budget', budget(0.01)])
    expect(result.code).toBe(1)
    expect(result.output).toContain('Over budget: Entry chunk (JS).')
  })

  it('compares against the base build and writes the markdown report', () => {
    const report = join(root, 'report.md')
    const result = run(['--dist', head, '--base', base, '--budget', budget(1000), '--markdown', report])
    expect(result.code).toBe(0)
    const markdown = readFileSync(report, 'utf8')
    expect(markdown).toContain('<!-- frontend-bundle-size -->')
    expect(markdown).toMatch(/\| Entry chunk \(JS\) \| [\d.]+ kB \| [\d.]+ kB \| \+[\d.]+ kB \|/)
  })

  it('fails when the budget file lacks a metric', () => {
    const path = join(root, 'budget-partial.json')
    writeFileSync(path, JSON.stringify({ entryJsGzipKb: 1000 }))
    expect(run(['--dist', head, '--budget', path]).code).not.toBe(0)
  })
})
