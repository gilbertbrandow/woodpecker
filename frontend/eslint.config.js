import e18e from '@e18e/eslint-plugin'
import comments from '@eslint-community/eslint-plugin-eslint-comments/configs'
import eslintReact from '@eslint-react/eslint-plugin'
import js from '@eslint/js'
import json from '@eslint/json'
import stylistic from '@stylistic/eslint-plugin'
import jsxA11y from 'eslint-plugin-jsx-a11y-x'
import reactHooks from 'eslint-plugin-react-hooks'
import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import woodpecker from './eslint-rules/woodpecker.js'

const asErrors = (configs) =>
  Object.fromEntries(
    [configs]
      .flat()
      .flatMap((config) => Object.entries(config.rules ?? {}))
      .map(([rule, setting]) => {
        if (Array.isArray(setting)) return [rule, ['error', ...setting.slice(1)]]
        return [rule, setting === 'off' || setting === 0 ? 'off' : 'error']
      }),
  )

const reactHooksRules = Object.fromEntries(
  Object.keys(reactHooks.configs['recommended-latest'].rules).map((rule) => [rule, 'error']),
)

const eslintReactRulesOwnedByReactHooks = Object.fromEntries(
  [
    'error-boundaries',
    'exhaustive-deps',
    'globals',
    'immutability',
    'purity',
    'refs',
    'rules-of-hooks',
    'set-state-in-effect',
    'set-state-in-render',
    'static-components',
    'unsupported-syntax',
    'use-memo',
  ].map((rule) => [`@eslint-react/${rule}`, 'off']),
)

const neverDisabled = [
  '@typescript-eslint/ban-ts-comment',
  '@typescript-eslint/no-explicit-any',
  '@typescript-eslint/no-floating-promises',
  '@typescript-eslint/no-misused-promises',
  '@typescript-eslint/no-unsafe-*',
  '@typescript-eslint/switch-exhaustiveness-check',
  'react-hooks/exhaustive-deps',
  'react-hooks/rules-of-hooks',
  '@eslint-react/no-leaked-conditional-rendering',
  '@eslint-react/web-api-*',
  'eqeqeq',
  'no-console',
  'no-debugger',
]


export default defineConfig([
  globalIgnores(['dist/', 'coverage/', 'node_modules/']),
  {
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
      reportUnusedInlineConfigs: 'error',
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
      eslintReact.configs['strict-type-checked'],
      jsxA11y.configs.strict,
      comments.recommended,
    ],
    plugins: { 'react-hooks': reactHooks, '@stylistic': stylistic, woodpecker },
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ['vite.config.ts', 'vitest.config.ts'], defaultProject: 'tsconfig.node.json' },
        tsconfigRootDir: import.meta.dirname,
      },
      globals: { ...globals.browser },
    },
    rules: {
      ...asErrors(eslintReact.configs['strict-type-checked']),
      ...asErrors(jsxA11y.configs.strict),
      ...eslintReactRulesOwnedByReactHooks,
      ...reactHooksRules,
      '@eslint-react/dom-no-unknown-property': 'error',
      '@eslint-react/no-duplicate-key': 'error',
      '@eslint-react/no-implicit-key': 'error',
      '@eslint-react/no-missing-context-display-name': 'error',
      'woodpecker/no-style-prop': 'error',
      'woodpecker/use-stat-group': 'error',
      'woodpecker/use-progress-copy': 'error',
      'woodpecker/use-formatters': 'error',
      'woodpecker/no-bottom-action-bar': 'error',
      'woodpecker/sentence-case': 'error',
      '@stylistic/jsx-self-closing-comp': 'error',
      '@stylistic/jsx-shorthand-boolean': 'error',
      '@stylistic/jsx-shorthand-fragment': 'error',
      '@stylistic/jsx-curly-brace-presence': ['error', { props: 'never', children: 'never', propElementValues: 'always' }],
      '@eslint-community/eslint-comments/require-description': 'error',
      '@eslint-community/eslint-comments/no-use': ['error', { allow: ['eslint-disable-next-line'] }],
      '@eslint-community/eslint-comments/no-restricted-disable': ['error', ...neverDisabled],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/strict-boolean-expressions': ['error', { allowString: true, allowNumber: false, allowNullableObject: true, allowNullableBoolean: true, allowNullableString: true, allowNullableNumber: false, allowAny: false }],
      '@typescript-eslint/no-explicit-any': ['error', { fixToUnknown: false, ignoreRestArgs: false }],
      '@typescript-eslint/only-throw-error': ['error', {
        allow: [{ from: 'package', package: '@tanstack/router-core', name: ['Redirect', 'NotFoundError'] }],
      }],
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-import-type-side-effects': 'error',
      '@typescript-eslint/ban-ts-comment': ['error', { minimumDescriptionLength: 10 }],
      eqeqeq: ['error', 'always'],
      'no-console': 'error',
      'no-debugger': 'error',
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-alert': 'error',
      'no-eval': 'error',
      'no-param-reassign': 'error',
      'no-var': 'error',
      'prefer-const': 'error',
      'object-shorthand': 'error',
      'no-nested-ternary': 'error',
    },
  },
  {
    files: ['src/components/StatGroup.tsx'],
    rules: { 'woodpecker/use-stat-group': 'off' },
  },
  {
    files: ['src/lib/format.ts'],
    rules: { 'woodpecker/use-formatters': 'off' },
  },
  {
    files: ['src/pages/SubsetPage.tsx', 'src/pages/SchedulePage.tsx', 'src/pages/TrainingPage.tsx', 'src/pages/RunPage.tsx', 'src/pages/*Tabs.tsx', 'src/pages/SubsetNewPage.tsx', 'src/pages/ScheduleNewPage.tsx', 'src/pages/TrainingNewPage.tsx'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          group: ['**/components/ui/alert-dialog'],
          message: 'Entity pages confirm lock, delete, clear and abort through EntityPage: give the action a confirm kind, and the shell shows the standard dialog.',
        }],
      }],
    },
  },
  {
    files: ['src/lib/progressCopy.ts'],
    rules: { 'woodpecker/use-progress-copy': 'off' },
  },
  {
    files: ['package.json'],
    language: 'json/json',
    plugins: { e18e, json },
    rules: { 'e18e/ban-dependencies': 'error' },
  },
  {
    files: ['eslint.config.js', 'eslint-rules/**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: { globals: { ...globals.node, ...globals.vitest } },
  },
])
