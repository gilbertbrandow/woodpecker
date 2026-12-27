import type { FilterSpec, FilterHandler } from './types'
import { searchHandler } from './search'
import { multiHandler } from './multi'
import { customHandler } from './custom'
import { entityHandler } from './entity'
import { setHandler } from './set'
import { dateHandler } from './date'
import { rangeHandler } from './range'
import { durationHandler } from './duration'

const FILTER_HANDLERS: Record<FilterSpec['type'], FilterHandler> = {
  search: searchHandler,
  multi: multiHandler,
  custom: customHandler,
  entity: entityHandler,
  set: setHandler,
  date: dateHandler,
  range: rangeHandler,
  duration: durationHandler,
}

export function getHandler(spec: FilterSpec): FilterHandler {
  return FILTER_HANDLERS[spec.type]
}
