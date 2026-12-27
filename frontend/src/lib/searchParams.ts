export function searchInt(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isInteger(raw) ? raw : null
  if (typeof raw !== 'string' || raw === '') return null
  const n = Number.parseInt(raw, 10)
  return Number.isInteger(n) ? n : null
}
