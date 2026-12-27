import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { gzipSync } from 'node:zlib'

const COMMENT_MARKER = '<!-- frontend-bundle-size -->'

const { values: args } = parseArgs({
  options: {
    dist: { type: 'string', default: 'dist' },
    base: { type: 'string' },
    budget: { type: 'string', default: 'bundle-budget.json' },
    markdown: { type: 'string' },
  },
})

const METRICS = [
  { key: 'entryJsGzipKb', label: 'Entry chunk (JS)' },
  { key: 'totalJsGzipKb', label: 'All JS' },
  { key: 'totalCssGzipKb', label: 'All CSS' },
]

const gzipKb = async (path) => gzipSync(await readFile(path), { level: 9 }).length / 1000

const measure = async (distDir) => {
  const assetsDir = join(distDir, 'assets')
  const assets = await readdir(assetsDir)
  const html = await readFile(join(distDir, 'index.html'), 'utf8')
  const entry = html.match(/<script type="module"[^>]*src="\/assets\/([^"]+\.js)"/)?.[1]
  if (entry === undefined) throw new Error(`No entry <script type="module"> found in ${join(distDir, 'index.html')}`)
  const total = async (extension) => {
    const sizes = await Promise.all(assets.filter((file) => file.endsWith(extension)).map((file) => gzipKb(join(assetsDir, file))))
    return sizes.reduce((sum, size) => sum + size, 0)
  }
  return {
    entryJsGzipKb: await gzipKb(join(assetsDir, entry)),
    totalJsGzipKb: await total('.js'),
    totalCssGzipKb: await total('.css'),
  }
}

const budget = JSON.parse(await readFile(args.budget, 'utf8'))
const head = await measure(args.dist)
const base = args.base === undefined ? undefined : await measure(args.base)

const kb = (value) => `${value.toFixed(1)} kB`
const delta = (now, before) => {
  const change = now - before
  if (Math.abs(change) < 0.05) return '±0.0 kB'
  return `${change > 0 ? '+' : '−'}${Math.abs(change).toFixed(1)} kB`
}

const rows = METRICS.map(({ key, label }) => {
  const limit = budget[key]
  if (typeof limit !== 'number') throw new Error(`${args.budget} has no numeric "${key}"`)
  return { label, size: head[key], before: base?.[key], limit, over: head[key] > limit }
})
const overBudget = rows.filter((row) => row.over)

const header = base === undefined ? '| | Size (gzip) | Budget | |' : '| | Base | This PR | Change | Budget | |'
const divider = base === undefined ? '|---|---:|---:|---|' : '|---|---:|---:|---:|---:|---|'
const tableRows = rows.map(({ label, size, before, limit, over }) => {
  const status = over ? '❌ over' : '✅'
  return before === undefined
    ? `| ${label} | ${kb(size)} | ${kb(limit)} | ${status} |`
    : `| ${label} | ${kb(before)} | ${kb(size)} | ${delta(size, before)} | ${kb(limit)} | ${status} |`
})
const verdict =
  overBudget.length === 0
    ? 'Within budget.'
    : `Over budget: ${overBudget.map(({ label }) => label).join(', ')}. Make the bundle smaller, or raise the limit in \`frontend/bundle-budget.json\` in this PR and say why.`
const report = [COMMENT_MARKER, '### Frontend bundle size', '', header, divider, ...tableRows, '', verdict, ''].join('\n')

console.log(report)
if (args.markdown !== undefined) await writeFile(args.markdown, report)
if (overBudget.length > 0) process.exit(1)
