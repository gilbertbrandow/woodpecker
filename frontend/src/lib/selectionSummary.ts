export function selectionSummary<T>(items: readonly T[], nameOf: (item: T) => string, pluralNoun: string): string | null {
  if (items.length === 0) return null
  if (items.length === 1) return nameOf(items[0])
  return `${items.length} ${pluralNoun}`
}
