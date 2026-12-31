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

export default {
  meta: { name: 'woodpecker' },
  rules: { 'no-style-prop': noStyleProp, 'use-stat-group': useStatGroup },
}
