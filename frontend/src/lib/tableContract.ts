import type * as React from 'react'
import type { ColumnDef, RowData, StockFeatures } from '@tanstack/react-table'
import type {
  DateFilterSpec,
  DurationFilterSpec,
  FilterSpec,
  MultiFilterSpec,
  RangeFilterSpec,
  SearchFilterSpec,
} from '../components/filters/types'
import { request } from './request'

export type FilterKind = 'entity' | 'multi' | 'date' | 'range' | 'set'

export type ContractFilter = {
  readonly kind: FilterKind
  readonly ops: readonly string[]
  readonly valueType: 'int' | 'str'
  readonly values?: readonly string[] | null
}

export type TableContract = {
  readonly name: string
  readonly path: string
  readonly pathParams: readonly string[]
  readonly search: boolean
  readonly filters: { readonly [key: string]: ContractFilter }
  readonly sorts: readonly string[]
  readonly defaultSort: { readonly key: string; readonly dir: 'asc' | 'desc' }
  readonly params: { readonly [key: string]: 'bool' | 'int' | 'str' }
}

export type FilterKeyOf<C extends TableContract> = Extract<keyof C['filters'], string>
export type SortKeyOf<C extends TableContract> = C['sorts'][number]
export type OpOf<C extends TableContract, K extends FilterKeyOf<C>> = C['filters'][K]['ops'][number]

type ParamValue<P> = P extends 'bool' ? boolean : P extends 'int' ? number : string
export type ParamsOf<C extends TableContract> = { [K in keyof C['params']]?: ParamValue<C['params'][K]> }
export type PathParamsOf<C extends TableContract> = { [K in C['pathParams'][number]]: number | string }

export type TableFetchParams = {
  filters: Record<string, string[]>
  page: number
  pageSize: number
  sort?: { key: string; dir: 'asc' | 'desc' }
}

export type TablePage<T> = { items: T[]; total: number }

export type TableSource<C extends TableContract, T> = {
  readonly contract: C
  readonly fetch: (params: TableFetchParams) => Promise<TablePage<T>>
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

export type MultiOptionLabels<V extends string> = Record<V, { label: string; icon: React.ReactNode }>

type KeyedSpec<S, K extends string> = DistributiveOmit<S, 'key' | 'nullable' | 'allowedOps'> & { key: K }

type EntityLikeSpec = Extract<FilterSpec, { type: 'entity' }>
type SetLikeSpec = Extract<FilterSpec, { type: 'set' }>

type ExhaustiveMultiSpec<K extends string, V extends string> = KeyedSpec<Omit<MultiFilterSpec, 'options'>, K> & {
  options: MultiOptionLabels<V>
}

type SpecFor<F, K extends string> =
  F extends { kind: 'multi'; values: readonly (infer V extends string)[] }
    ? ExhaustiveMultiSpec<K, V>
    : F extends { kind: 'multi' }
      ? KeyedSpec<MultiFilterSpec, K>
      : F extends { kind: 'entity' }
        ? KeyedSpec<EntityLikeSpec, K>
        : F extends { kind: 'date' }
          ? KeyedSpec<DateFilterSpec, K>
          : F extends { kind: 'range' }
            ? KeyedSpec<RangeFilterSpec | DurationFilterSpec, K>
            : F extends { kind: 'set' }
              ? KeyedSpec<SetLikeSpec, K>
              : never

export type ContractFilterSpec<C extends TableContract> =
  | { [K in FilterKeyOf<C>]: SpecFor<C['filters'][K], K> }[FilterKeyOf<C>]
  | (C['search'] extends true ? SearchFilterSpec & { key: 'q' } : never)

export type FiltersOf<S extends { readonly contract: TableContract }> = ContractFilterSpec<S['contract']>[]

export type ServerColumn<T extends RowData> = ColumnDef<StockFeatures, T> extends infer D
  ? D extends unknown
    ? Omit<D, 'enableSorting'> & { enableSorting?: never }
    : never
  : never

type SourceOptions<C extends TableContract, Raw, T> = {
  params?: ParamsOf<C>
  filters?: Partial<Record<FilterKeyOf<C>, string[]>>
  select?: (raw: Raw) => TablePage<T>
} & (C['pathParams'] extends readonly [] ? { path?: undefined } : { path: PathParamsOf<C> })

type OptionsArg<C extends TableContract, Raw, T> = C['pathParams'] extends readonly []
  ? [options?: SourceOptions<C, Raw, T>]
  : [options: SourceOptions<C, Raw, T>]

export function contractUrl(
  contract: TableContract,
  query: URLSearchParams,
  path?: Record<string, number | string>,
): string {
  const resolved = contract.path.replace(/:([a-z_]+)/g, (_, name: string) => {
    const value = path?.[name]
    if (value === undefined) throw new Error(`${contract.name}: missing path param ${name}`)
    return encodeURIComponent(String(value))
  })
  const qs = query.toString()
  return qs ? `${resolved}?${qs}` : resolved
}

export function contractQuery(
  params: TableFetchParams,
  options?: { params?: Record<string, boolean | number | string | undefined>; filters?: Record<string, string[] | undefined> },
): URLSearchParams {
  const query = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize) })
  const filters: Record<string, string[] | undefined> = { ...params.filters, ...(options?.filters ?? {}) }
  for (const [key, values] of Object.entries(filters)) {
    for (const value of values ?? []) query.append(key, value)
  }
  if (params.sort) query.set('sort', `${params.sort.key}:${params.sort.dir}`)
  for (const [key, value] of Object.entries(options?.params ?? {})) {
    if (value === undefined || value === false) continue
    query.set(key, value === true ? 'true' : String(value))
  }
  return query
}

export function tableSource<T, Raw = TablePage<T>>() {
  return <const C extends TableContract>(contract: C, ...[options]: OptionsArg<C, Raw, T>): TableSource<C, T> => ({
    contract,
    fetch: async (params) => {
      const url = contractUrl(contract, contractQuery(params, options), options?.path)
      const raw = await request<Raw>(url)
      return options?.select ? options.select(raw) : (raw as unknown as TablePage<T>)
    },
  })
}

export function observeFetch<C extends TableContract, T>(
  source: TableSource<C, T>,
  onFetch: (params: TableFetchParams) => void,
): TableSource<C, T> {
  return {
    contract: source.contract,
    fetch: (params) => {
      onFetch(params)
      return source.fetch(params)
    },
  }
}
