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

const noStyleProp = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow the style prop in favour of Tailwind classes' },
    schema: [],
    messages: {
      noStyle:
        'Style with Tailwind classes, combined with cn(). Only a value computed at runtime may use style, with `// eslint-disable-next-line woodpecker/no-style-prop -- <why it is only known at runtime>`.',
    },
  },
  create(context) {
    return {
      JSXAttribute(node) {
        if (node.name.type === 'JSXIdentifier' && node.name.name === 'style') {
          context.report({ node, messageId: 'noStyle' })
        }
      },
    }
  },
}

const woodpecker = { meta: { name: 'woodpecker' }, rules: { 'no-style-prop': noStyleProp } }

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
    files: ['package.json'],
    language: 'json/json',
    plugins: { e18e, json },
    rules: { 'e18e/ban-dependencies': 'error' },
  },
  {
    files: ['eslint.config.js'],
    extends: [js.configs.recommended],
    languageOptions: { globals: { ...globals.node } },
  },
])
