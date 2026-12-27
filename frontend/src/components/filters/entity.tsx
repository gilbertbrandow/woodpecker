import type { FilterHandler, EntityFilterSpec, EntityVal } from './types'
import { withNullable } from './null-ops'
import { selectionLabel } from './selection'

const baseEntityHandler: FilterHandler<EntityVal, EntityFilterSpec<unknown>> = {
  defaultOperator: 'is',
  operatorOptions: [
    { value: 'is', label: 'is', symbol: '=', symbolPlural: '∈' },
    { value: 'is_not', label: 'is not', symbol: '≠', symbolPlural: '∉' },
  ],
  defaultValue: () => ({ op: 'is', items: [] }),
  isEmpty: (value) => value.items.length === 0 && (value.pendingCount ?? 0) === 0,
  toUrl: (value, spec) => {
    const ids = spec.serialize(value.items)
    return ids.length > 0 ? [value.op, ...ids] : []
  },
  // fromUrl returns items:[] — ServerDataTable fills items via its hydration mechanism
  fromUrl: (tokens) => {
    const op = tokens[0] === 'is' || tokens[0] === 'is_not' ? tokens[0] : 'is'
    return { op, items: [] }
  },
  getFetchParams: (value, spec) => {
    const ids = spec.serialize(value.items)
    return ids.length > 0 ? [value.op, ...ids] : []
  },
  getOperator: (value) => value.op,
  onOperatorSwitch: (newOp, current) => ({
    value: { op: newOp as 'is' | 'is_not', items: current.items },
    openEditor: false,
  }),
  chipSummary: (value, spec) => {
    const pendingCount = value.pendingCount ?? 0
    if (value.items.length === 0 && pendingCount === 0) return null
    if (value.items.length === 0) return 'loading'
    return spec.getChipLabel?.(value.items) ?? selectionLabel(value.items.length)
  },
  renderChipValue: (value, spec) => {
    const pendingCount = value.pendingCount ?? 0
    if (spec.renderChipValue && (value.items.length > 0 || pendingCount > 0)) {
      return spec.renderChipValue(value.items, pendingCount)
    }
    if (value.items.length === 0) return <span className="italic text-muted-foreground">…</span>
    const label = spec.getChipLabel
      ? spec.getChipLabel(value.items)
      : `${value.items.length} selected`
    return <span className="font-medium text-foreground">{label}</span>
  },
  renderEditor: (value, onChange, spec) => {
    const handleItemsChange = (items: unknown[]): void => { onChange({ ...value, items }) }
    const content = spec.renderContent
      ? spec.renderContent(value.items, handleItemsChange)
      : spec.render(value.items, handleItemsChange)
    return <div className={spec.editorClassName ?? "w-72"}>{content}</div>
  },
  getLabel: (spec) =>
    spec.label ?? (spec.key.charAt(0).toUpperCase() + spec.key.slice(1)),
  getIcon: (spec) => spec.icon ?? null,
  selectionCount: (value) => value.items.length + (value.pendingCount ?? 0),
}

export const entityHandler = withNullable(
  baseEntityHandler,
  (op) => ({ op, items: [] }),
)
