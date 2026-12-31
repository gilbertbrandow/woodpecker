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
