export function solveTimeRange([v1, v2]: (number | undefined)[]): { min: number | null; max: number | null } {
  const max = v2 === 0 ? null : (v2 ?? null)
  const min = v1 === undefined || v1 === 0 || max === null || v1 >= max ? null : v1
  return { min, max }
}
