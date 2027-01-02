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

const STAT_VALUE_SIZE = /^text-(lg|[2-9]?xl)$/

const isStatValueClassList = (classList) => {
  const classes = classList.split(/\s+/).map((c) => c.split(':').pop())
  return classes.includes('tabular-nums') && classes.includes('font-semibold') && classes.some((c) => STAT_VALUE_SIZE.test(c))
}

const stringsIn = (node) => {
  if (node === null || typeof node !== 'object') return []
  if (node.type === 'Literal' && typeof node.value === 'string') return [node.value]
  if (node.type === 'TemplateElement') return [node.value.cooked ?? '']
  return Object.entries(node)
    .filter(([key]) => key !== 'parent')
    .flatMap(([, child]) => (Array.isArray(child) ? child.flatMap(stringsIn) : stringsIn(child)))
}

const useStatGroup = {
  meta: {
    type: 'problem',
    docs: { description: 'Show headline numbers with the shared StatGroup component' },
    schema: [],
    messages: {
      useStatGroup:
        'Headline stats go in <StatGroup stats={[{ label, value, detail }]} /> from components/StatGroup, so every stat box looks the same. Do not style a big tabular number by hand.',
    },
  },
  create(context) {
    return {
      JSXAttribute(node) {
        if (node.name.type !== 'JSXIdentifier' || node.name.name !== 'className' || node.value === null) return
        if (isStatValueClassList(stringsIn(node.value).join(' '))) {
          context.report({ node, messageId: 'useStatGroup' })
        }
      },
    }
  },
}

const RUN_NUMBER_BEFORE_VALUE = /\b[Rr]un #?\s*$/
const RUN_HASH = /\b[Rr]un #/
const OFF_VOCABULARY = /\bon track\b|\bpuzzles completed\b|\bcompleted vs\b|\bupcoming\b/i

const useProgressCopy = {
  meta: {
    type: 'problem',
    docs: { description: 'Name runs and describe progress with the shared vocabulary in lib/progressCopy' },
    schema: [],
    messages: {
      runName:
        'Name a run with runName(runIndex) or runOfTotal(runIndex, runCount) from lib/progressCopy, so every run reads "Run 1" or "Run 1 of 5".',
      vocabulary:
        'Progress copy uses fixed words from lib/progressCopy: how far you are is Progress, pace is Ahead, On schedule, Behind or Overdue, a finished puzzle is resolved, and a run that has not begun is Not started (StatusBadge).',
    },
  },
  create(context) {
    const check = (node, text, followedByValue) => {
      if (RUN_HASH.test(text) || (followedByValue && RUN_NUMBER_BEFORE_VALUE.test(text))) {
        context.report({ node, messageId: 'runName' })
      } else if (OFF_VOCABULARY.test(text)) {
        context.report({ node, messageId: 'vocabulary' })
      }
    }
    return {
      Literal(node) {
        if (typeof node.value !== 'string') return
        const isLeftOfConcat = node.parent.type === 'BinaryExpression' && node.parent.operator === '+' && node.parent.left === node
        check(node, node.value, isLeftOfConcat)
      },
      TemplateLiteral(node) {
        node.quasis.forEach((quasi, i) => {
          check(quasi, quasi.value.cooked ?? '', i < node.expressions.length)
        })
      },
      JSXText(node) {
        const siblings = node.parent.children ?? []
        const next = siblings[siblings.indexOf(node) + 1]
        check(node, node.value, next !== undefined && next.type === 'JSXExpressionContainer')
      },
    }
  },
}

const HAND_FORMATTING_METHODS = new Set(['toFixed', 'padStart'])
const LOCALE_METHODS = new Set(['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'])
const PERCENT_AFTER_VALUE = /^\s*%/
const LAYOUT_KEYS = new Set(['style', 'x', 'y', 'width', 'height', 'left', 'right', 'top', 'bottom', 'offset'])

const keyName = (node) => {
  if (node.type === 'JSXAttribute' && node.name.type === 'JSXIdentifier') return node.name.name
  if (node.type === 'Property' && node.key.type === 'Identifier') return node.key.name
  return null
}

const isLayoutValue = (node) => {
  for (let current = node.parent; current; current = current.parent) {
    const key = keyName(current)
    if (key !== null && LAYOUT_KEYS.has(key)) return true
  }
  return false
}

const useFormatters = {
  meta: {
    type: 'problem',
    docs: { description: 'Format numbers, percentages and times with lib/format' },
    schema: [],
    messages: {
      method:
        'Format numbers with lib/format (formatPercent, formatDecimal, formatClock, formatClockMs, formatTimer, formatIsoDay), so every page shows "66.7%" and "0:26" the same way.',
      percent: 'Show a percentage with formatPercent(value) from lib/format, not by writing % after the value.',
      locale: 'A toLocale*String() call without a locale follows the browser, so one reader sees "1,905" and another "1 905". Use formatNumber or formatDate.',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee = node.callee
        if (callee.type === 'MemberExpression' && callee.property.type === 'Identifier' && HAND_FORMATTING_METHODS.has(callee.property.name)) {
          context.report({ node, messageId: 'method' })
        }
        if (callee.type === 'MemberExpression' && callee.property.type === 'Identifier' && LOCALE_METHODS.has(callee.property.name) && node.arguments.length === 0) {
          context.report({ node, messageId: 'locale' })
        }
      },
      TemplateLiteral(node) {
        if (isLayoutValue(node)) return
        node.quasis.forEach((quasi, i) => {
          if (i > 0 && PERCENT_AFTER_VALUE.test(quasi.value.cooked ?? '')) context.report({ node: quasi, messageId: 'percent' })
        })
      },
      JSXText(node) {
        const siblings = node.parent.children ?? []
        const previous = siblings[siblings.indexOf(node) - 1]
        if (previous !== undefined && previous.type === 'JSXExpressionContainer' && PERCENT_AFTER_VALUE.test(node.value)) {
          context.report({ node, messageId: 'percent' })
        }
      },
    }
  },
}

const isBottomBar = (classList) => {
  const classes = classList.split(/\s+/).map((c) => c.split(':').pop())
  return classes.includes('sticky') && classes.includes('bottom-0')
}

const noBottomActionBar = {
  meta: {
    type: 'problem',
    docs: { description: 'Keep page actions in the entity tab bar, not in a bar stuck to the bottom' },
    schema: [],
    messages: {
      bottomBar:
        'Page actions go in the tab bar of EntityPage (its primary and overflow props), on every screen size. Do not pin an action bar to the bottom of the page.',
    },
  },
  create(context) {
    return {
      JSXAttribute(node) {
        if (node.name.type !== 'JSXIdentifier' || node.name.name !== 'className' || node.value === null) return
        if (isBottomBar(stringsIn(node.value).join(' '))) context.report({ node, messageId: 'bottomBar' })
      },
    }
  },
}

const CONCEPT_CAPITALISED_IN_LABEL = /\b(New|Create|Start|Continue|Lock|Delete|Abort|My) (Subset|Schedule|Training|Run|Source)s?\b/

const sentenceCase = {
  meta: {
    type: 'problem',
    docs: { description: 'Write labels and headings in sentence case' },
    schema: [],
    messages: {
      sentenceCase: 'Write labels in sentence case: "New subset", "Create schedule", "Start training".',
    },
  },
  create(context) {
    const check = (node, text) => {
      if (CONCEPT_CAPITALISED_IN_LABEL.test(text)) context.report({ node, messageId: 'sentenceCase' })
    }
    return {
      Literal(node) {
        if (typeof node.value === 'string') check(node, node.value)
      },
      TemplateElement(node) {
        check(node, node.value.cooked ?? '')
      },
      JSXText(node) {
        check(node, node.value)
      },
    }
  },
}

export default {
  meta: { name: 'woodpecker' },
  rules: {
    'no-style-prop': noStyleProp,
    'use-stat-group': useStatGroup,
    'use-progress-copy': useProgressCopy,
    'use-formatters': useFormatters,
    'no-bottom-action-bar': noBottomActionBar,
    'sentence-case': sentenceCase,
  },
}
