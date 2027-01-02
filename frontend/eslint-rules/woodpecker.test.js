import { RuleTester } from 'eslint'
import woodpecker from './woodpecker.js'

const ruleTester = new RuleTester({
  languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
})

const useStatGroup = [{ messageId: 'useStatGroup' }]

ruleTester.run('use-stat-group', woodpecker.rules['use-stat-group'], {
  valid: [
    '<span className="font-mono text-xs font-semibold tabular-nums" />',
    '<span className="text-2xl font-semibold" />',
    '<span className="text-lg tabular-nums" />',
    '<span className={cn("tabular-nums", "text-sm")} />',
    '<span id="text-2xl font-semibold tabular-nums" />',
  ],
  invalid: [
    { code: '<p className="text-lg font-semibold tabular-nums" />', errors: useStatGroup },
    { code: '<p className="tabular-nums text-3xl font-semibold leading-none" />', errors: useStatGroup },
    { code: '<p className={cn("font-semibold tabular-nums", big && "sm:text-xl")} />', errors: useStatGroup },
    { code: '<p className={`text-2xl ${big ? "font-semibold" : ""} tabular-nums`} />', errors: useStatGroup },
  ],
})

ruleTester.run('no-style-prop', woodpecker.rules['no-style-prop'], {
  valid: ['<div className="w-4" />'],
  invalid: [{ code: '<div style={{ width: 4 }} />', errors: [{ messageId: 'noStyle' }] }],
})

const runName = [{ messageId: 'runName' }]
const vocabulary = [{ messageId: 'vocabulary' }]

ruleTester.run('use-progress-copy', woodpecker.rules['use-progress-copy'], {
  valid: [
    'const label = runName(i)',
    'const title = `Start ${runName(i)}`',
    '<span>{runOfTotal(i, n)}</span>',
    '<p>Runs</p>',
    'const heading = "Run by run"',
    '<p>Ahead of schedule</p>',
    'const text = "puzzles resolved"',
    '<button>Continue run</button>',
  ],
  invalid: [
    { code: 'const label = "Upcoming"', errors: vocabulary },
    { code: 'const label = `Run ${i + 1}`', errors: runName },
    { code: 'const label = `Ready for Run #${i + 1}`', errors: runName },
    { code: 'const label = "Run " + (i + 1)', errors: runName },
    { code: '<span>Run {i + 1}</span>', errors: runName },
    { code: '<p>Run #{i + 1} overdue</p>', errors: runName },
    { code: '<button>Start run {i + 1}</button>', errors: runName },
    { code: 'const text = `before you start run #${i + 1}`', errors: runName },
    { code: 'const text = "Try to stay on track"', errors: vocabulary },
    { code: '<p>Cumulative puzzles completed vs schedule targets</p>', errors: vocabulary },
    { code: 'const tip = `${n} puzzles completed`', errors: vocabulary },
  ],
})

const method = [{ messageId: 'method' }]
const percent = [{ messageId: 'percent' }]

ruleTester.run('use-formatters', woodpecker.rules['use-formatters'], {
  valid: [
    'const text = formatPercent(value)',
    '<span>{formatPercent(value)}</span>',
    'const label = `${count} puzzles`',
    '<span>{count} puzzles</span>',
    '<span>100%</span>',
    'const width = "w-[50%]"',
    '<div style={{ width: `${pct}%` }} />',
    '<rect x={`${x}%`} width={`${w}%`} />',
    'const when = date.toLocaleString("en-GB", { hour: "2-digit" })',
  ],
  invalid: [
    { code: 'const text = value.toFixed(1)', errors: method },
    { code: 'const text = String(s).padStart(2, "0")', errors: method },
    { code: 'const text = `${value}%`', errors: percent },
    { code: '<span>{value} %</span>', errors: percent },
    { code: '<span>{value}%</span>', errors: percent },
    { code: 'const text = count.toLocaleString()', errors: [{ messageId: 'locale' }] },
    { code: 'const text = date.toLocaleDateString()', errors: [{ messageId: 'locale' }] },
  ],
})

const sentenceCaseErrors = [{ messageId: 'sentenceCase' }]

ruleTester.run('no-bottom-action-bar', woodpecker.rules['no-bottom-action-bar'], {
  valid: [
    '<div className="sticky top-0" />',
    '<div className="fixed inset-x-0 bottom-0" />',
  ],
  invalid: [
    { code: '<div className="sticky bottom-0 border-t" />', errors: [{ messageId: 'bottomBar' }] },
    { code: '<div className={cn("sm:sticky", "bottom-0")} />', errors: [{ messageId: 'bottomBar' }] },
  ],
})

ruleTester.run('sentence-case', woodpecker.rules['sentence-case'], {
  valid: [
    'const leaf = "New subset"',
    '<h1>Start training</h1>',
    'const title = `Continue ${runName(i)}`',
    'const name = "Subset"',
  ],
  invalid: [
    { code: 'const leaf = "New Subset"', errors: sentenceCaseErrors },
    { code: '<h1>New Training</h1>', errors: sentenceCaseErrors },
    { code: 'const label = `Create Schedule`', errors: sentenceCaseErrors },
    { code: '<span>My Training</span>', errors: sentenceCaseErrors },
  ],
})
