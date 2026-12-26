# TableContract: backend-declared, generated, strict contract for every server table

An audit found 10 tables where the UI offered a sort or filter the backend silently ignored (7 tables with fixed `ORDER BY`, an opening "is not" operator that did nothing, a decoy filter that used only the first value). The root cause was that a table's capabilities were declared implicitly — by whichever `TableQuery` methods a route happened to call — so nothing tied the frontend to them. We decided that every server-paginated list endpoint declares a **TableContract** in its service module, that the contract alone applies search, filters, sort and pagination, and that the frontend's types are generated from it so an unsupported sort, filter, operator or value cannot compile.

## Decisions

- **Contract in the service.** Each contract lives next to the SQL it describes and is collected in a registry. Routes only do `TableQuery(request, CONTRACT)` and pass it to the service, which applies everything with one `tq.apply(...)`.
- **Contract owns the logic.** Sorts and filters are functions over one target type per contract — raw SQL parts, an ORM `Select`, or in-memory rows — via helpers (`sql_sort`, `orm_sort`, `row_sort`, …) or custom callables. Two-stage filters (SQL pre-filter plus Python post-filter, e.g. computed training states) declare both stages. A service cannot read a filter and then forget to apply it.
- **Generated TypeScript.** A Flask CLI command writes `frontend/src/generated/tableContracts.ts` (names, types, operators, values, endpoint path, default sort — never SQL). CI fails when it is stale.
- **The fetcher carries its contract.** List API functions are built with `tableFetcher(contract)`; `ServerDataTable` takes one `source` prop and derives filter keys, operators, sortable columns and default sort from it. Fixed params (e.g. `locked=true`) are declared flags set only via the fetcher.
- **Sortability comes only from the contract.** `enableSorting` is removed from column definitions; a column sorts iff its id is a declared sort key. `initialSorting` is replaced by the contract's default sort.
- **Exhaustive labels.** Multi-filter options are `Record<ContractValue, { label, icon }>`; a new backend value does not compile until it has a label.
- **Strict everywhere, including production.** Undeclared filter keys, operators, values or sort keys return a 400 with the standard error envelope. The frontend drops undeclared params when hydrating from the URL, so stale bookmarks degrade instead of erroring.
- **CI enforcement.** `tsc`; type-level `@ts-expect-error` tests proving invalid specs do not compile; one generic backend test over the registry asserting every declared filter, operator and sort is accepted, applied and changes the result, and that undeclared ones get a 400.

## Considered options

- **Implicit declaration (status quo).** Rejected — it is exactly what drifted.
- **Contract fetched at runtime from an endpoint.** Rejected — no compile-time errors, so the mistake stays possible.
- **Hand-written TypeScript mirror plus a parity test.** Rejected — drift is still writable; it is only caught afterwards.
- **OpenAPI + codegen (DRF/drf-spectacular style).** Same idea, but a large tooling detour for a Flask + raw-SQL backend.
- **Lenient production (drop and log unknown params).** Rejected in favour of an explicit 400: an unsupported parameter should say so.

## Consequences

- Every list service signature changes from many `FilterList` arguments to a single `tq`. Migration is table by table; the old `str_filter`/`int_filter`/… parsing methods are deleted once the last table moves.
- Each contract must carry its URL path; a backend test checks it matches a registered route.
- Supersedes the "calling a filter method IS the declaration" rule in `CONTEXT.md`. ADR 0028 (controlled `serverSorting` prop) still holds; it now receives sortability from the contract.
