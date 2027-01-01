# Frontend Agent Guide

## Lint and typecheck

`make -C frontend lint` (also part of the root `make lint`) runs:

- `npm run typecheck` — `tsc --noEmit` with TypeScript 7 (`node_modules/typescript7`).
- `npm run lint` — ESLint 10, `eslint --max-warnings 0 .` with the flat config in `eslint.config.js`.
- `npm run knip` — fails on unused files, unused dependencies, imports of packages missing from `package.json`, and unused exports. Config in `knip.json`: exports used only inside their own file are allowed, and the shadcn wrappers in `src/components/ui/` and the generated `src/generated/` may export more than the app uses. Delete dead code rather than adding ignores.
- `npm run check:deps` — the dependency health check, see [Dependency and bundle guardrails](#dependency-and-bundle-guardrails).

typescript-eslint cannot load TypeScript 7 yet, so the root `typescript` dependency stays on 6.0.x for ESLint and the compiler runs from the `typescript7` alias. Dependabot ignores major and minor `typescript` bumps for this reason. Do not bump the root `typescript` until typescript-eslint supports the new version.

The config is deliberately strict and any warning fails the build:

- typescript-eslint `strictTypeChecked` + `stylisticTypeChecked`.
- `@eslint-react` `strict-type-checked` (React 19 APIs, leaked timers and listeners, leaked `&&` renders, unstable default props, missing button types), with every rule as an error.
- Every `react-hooks` rule, including the React Compiler rules. `@eslint-react`'s copies of those rules are off so each problem is reported once, under `react-hooks/*`.
- `jsx-a11y-x` strict.
- `woodpecker/no-style-prop`: no `style` prop on any element or component.
- `woodpecker/use-stat-group`: no hand-styled headline number. A `className` that combines `tabular-nums`, `font-semibold` and `text-lg` or larger is reported anywhere but `src/components/StatGroup.tsx`. See "Stat boxes" below.

Writing React 19 code:

- Components take `ref` as a prop (`ref?: React.Ref<T>`, or `React.ComponentProps<typeof X>` for wrappers); never `forwardRef`.
- Read context with `use(Context)` and provide it with `<Context value={...}>`; give each context a `displayName`.
- Fix the code, not the rule. Prefer deriving state during render, event handlers, `useEffectEvent`, and the hooks in `src/hooks/` (`useDraftState`, `useQueryResults`, `useChartsReady`, `useHeldValue`) over effects that call `setState`.
- Without `noUncheckedIndexedAccess`, `arr[i]` is typed non-null, so a runtime guard on it is flagged as unnecessary. Use `arr.at(i)` (typed `T | undefined`) or `Object.hasOwn` for record lookups.
- Use `rendersContent(node)` from `src/lib/reactNode` instead of truthiness checks on `ReactNode`.

Suppressions are rare and enforced by `@eslint-community/eslint-comments`:

- Only `// eslint-disable-next-line <rule> -- <reason>` on the line directly above the reported line. File-wide and block disables are errors, and so is a missing reason or an unused directive.
- Some rules can never be disabled: `no-explicit-any`, `ban-ts-comment`, the `no-unsafe-*` and promise rules, `switch-exhaustiveness-check`, `react-hooks/rules-of-hooks`, `react-hooks/exhaustive-deps`, leaked rendering and leaked web API rules, `eqeqeq`, `no-console` and `no-debugger` (see `neverDisabled` in `eslint.config.js`).
- Inline `style` is only allowed for values computed at runtime (board size, progress widths, chart colours), as `// eslint-disable-next-line woodpecker/no-style-prop -- <why>`.
- A big tabular number that is not a stat (the live solve timer) may disable `woodpecker/use-stat-group` with its reason.

### Claude Code hooks

`.claude/settings.json` runs the same checks while an agent works:

- After every `Edit` / `Write` of a frontend `.ts`, `.tsx` or `.js` file, `.claude/hooks/lint-edited-file.sh` lints that file and hands any errors back to the agent.
- Before an agent finishes, `.claude/hooks/check-frontend.sh` runs the typecheck and lints every changed frontend file; it blocks finishing until they pass.

## Dependency and bundle guardrails

These checks fail the PR. Fix the cause; an exception goes in a file in the repo with a reason, so it shows up in review.

| Check | Where | Fails when | How to fix |
| --- | --- | --- | --- |
| `e18e/ban-dependencies` | ESLint on `package.json` | a dependency has a lighter or native replacement in the e18e list (e.g. `moment`, `lodash`) | use the suggested replacement |
| `npm run check:deps` | `make lint` | a direct dependency has had no stable release in 18 months, or `npm dedupe` would remove a duplicate | update or replace it, or add it to `dependency-allowlist.json` with a reason; run `npm dedupe` and commit the lockfile |
| `npm run check:bundle` | CI job "Frontend bundle size" | the gzip size of the entry chunk, all JS or all CSS goes over `bundle-budget.json` | make the bundle smaller, or raise the limit in the same PR and say why |
| Dependency review | `.github/workflows/dependency-review.yml` | a high-severity vulnerability, or a package on the `deny-packages` list (packages removed on purpose, like `react-chessground` and `tailwindcss-animate`) | drop the package |

- `dependency-allowlist.json` has a `stale` and a `duplicates` section, each mapping a package to its reason. The check fails on an entry without a reason, a `stale` entry for a package no longer in `package.json`, and a `duplicates` entry that is no longer duplicated.
- The staleness check reads release dates from the npm registry, so it can fail on a PR that didn't touch dependencies when a package crosses 18 months. That is on purpose.
- `check:bundle` measures `dist/` after `npx vite build` (gzip level 9, 1 kB = 1000 bytes, so its numbers are close to Vite's own). In CI it also builds the base branch and posts the comparison as one PR comment. Locally: `npx vite build && npm run check:bundle`.
- The Dependabot lockfile workflow runs `npm dedupe` after `npm install`, so Dependabot PRs pass the duplicate check.

## Styling

Tailwind CSS v4 is configured in CSS, not JavaScript. `src/index.css` holds the whole setup:

- `@theme` for fonts and the `3xl` breakpoint, and `@theme inline` mapping the theme colours (`--color-*`) and radii onto the HSL variables defined for `:root` and `.dark`.
- `@custom-variant dark` for class-based dark mode.
- `tw-animate-css` for the enter/exit utilities (`animate-in`, `fade-in-0`, `zoom-in-95`, `slide-in-from-*`). Unlike the old `tailwindcss-animate`, `duration-*` only changes an animation's length on elements that use these utilities, so it no longer overrides `animate-pulse` or arbitrary `animate-[...]` values.

Tailwind runs through the `@tailwindcss/vite` plugin; there is no PostCSS config. To add a theme colour, add its HSL variable to `:root` and `.dark` and a `--color-<name>: hsl(var(--<name>))` line to `@theme inline`.

## Stat boxes

Every headline figure (a count, an average, a total) goes through `StatGroup` in `src/components/StatGroup.tsx`. It draws the stats side by side in one bordered box with a divider between each, and picks its columns from the number of stats (two side by side, four as 2×2 on mobile and one row from `sm`, one stat as a narrow box):

```tsx
<StatGroup
  stats={[
    { label: 'Puzzles', value: formatNumber(count) },
    { label: 'Avg rating', value: avgRating, detail: `${min}–${max}` },
  ]}
/>
```

- `label` is a short noun phrase. `value` is the figure alone; put units, ranges, percentages and deltas in `detail` so the value never wraps.
- `value` and `detail` take any `ReactNode`, so tooltips and `DeltaBadge` go inside them (see `averageStats` in `src/features/board/OverviewStatsSection.tsx`).
- `className` only changes the layout, for example `sm:grid-cols-1` to stack the stats beside a card on the Dashboard. Never restyle the box or the figures.
- Do not write a local `StatCard` or style a large tabular number by hand; `woodpecker/use-stat-group` fails the lint.

## Error handling and toasts

### The one import rule

Always import `toast` from `src/lib/toast`, never from `sonner` directly:

```typescript
import { toast } from '../lib/toast'   // correct
import { toast } from 'sonner'         // wrong — bypasses icons and the design seam
```

The only legitimate exceptions are `main.tsx` (mounts `<Toaster />`) and `ToastPrototypePage.tsx` (uses raw sonner for design comparison).

### Call-site patterns

**Mutation with success feedback:**

```typescript
try {
  const result = await api.subsets.create(name)
  toast.success('Subset created', { description: `"${name}" has been added.` })
  void navigate({ to: '/app/subsets/$subsetId', params: { subsetId: String(result.id) } })
} catch {
  // empty — request() already showed the error toast
}
```

**Mutation that must reset UI state on failure:**

```typescript
setSubmitting(true)
try {
  await api.subsets.delete(id)
  void navigate({ to: '/app/subsets' })
} catch {
  setSubmitting(false)  // the only reason to catch — re-enable the button
}
```

**Mutation with no user feedback needed:**

```typescript
try {
  await api.settings.update(payload)
} catch {
  // empty
}
```

### What not to do

**Don't call `toast.error()` in feature code.** `request()` already called it before throwing. A second `toast.error` means the user sees two toasts for the same error.

**Don't inspect the caught error.** `request()` has already branched on HTTP status. Call sites never need to read `err.status`, `err.title`, or `err.detail`.

**Don't call `Sentry.captureException()` in feature code.** Frontend Sentry is reserved for browser-originated errors (JSON parse failures, React render crashes). Backend errors are already in backend Sentry with full stack traces — a duplicate frontend event adds noise without signal.

**Don't remove empty catch blocks.** They look like noise but serve two purposes: they prevent unhandled promise rejection warnings, and they prevent Sentry's `unhandledrejection` handler from double-capturing errors that `request()` already reported.

### Toast variant guide

| Variant | When |
| --------- | ------ |
| `toast.success()` | Mutation completed — something was created, saved, deleted, or locked |
| `toast.info()` | Something happened the user should know but didn't directly trigger (e.g. run started automatically) |
| `toast.warning()` | Action completed but with a caveat (e.g. only 87 of 100 puzzles could be sourced) |
| `toast.error()` | Only inside `request()` — never in feature code |

### Module map

| Module | Responsibility |
| -------- | --------------- |
| `src/lib/request.ts` | HTTP machinery: `request()`, `ApiError`, all error side-effects (toast, redirect, Sentry) |
| `src/lib/api.ts` | API surface: typed method wrappers and all domain types. No branching logic. |
| `src/lib/toast.tsx` | Toast wrapper: injects variant-matching icons, enforces the single import seam |

`request()` is the only place that should ever call `toast.error`, `navigateTo('/')`, or `Sentry.captureException`. Adding any of these three in feature code is always wrong.

## Data tables

All server-paginated, filterable tables use `ServerDataTable` from
`src/components/ServerDataTable.tsx`. Never build ad-hoc pagination loops;
always reach for this component.

### Minimal wiring

The table reads what it can offer from the backend `TableContract`, exported to `src/generated/tableContracts.ts` (never edit it; run `make table-contracts`). An API method returns a `source` built with `tableSource`, which carries the contract and the fetcher:

```typescript
// src/lib/api.ts
list: () => tableSource<Thing>()(tableContracts.things),

// component
const SOURCE = api.things.list()
const FILTERS: FiltersOf<typeof SOURCE> = [
  { type: 'search', key: 'q' },
  { type: 'multi', key: 'status', label: 'Status', icon: DATA_ICONS.status, options: {
    active: { label: 'Active', icon: <Activity /> },
    done: { label: 'Done', icon: <Check /> },
  } },
]

<ServerDataTable source={SOURCE} columns={columns} filters={FILTERS} pageSize={20} pinnedColumns={2} />
```

- Columns are built with `serverCol` / `serverActionCol`. A column is sortable when its `id` or `accessorKey` is a sort in the contract; `enableSorting` is a type error.
- The default sort comes from the contract. URL params the contract does not declare (sorts, operators, values) are dropped when the table hydrates.
- `filters` only type-checks for keys, kinds and values the contract declares. Multi filters need a label for every contract value. Operator menus only show the contract's operators, including `set` / `not_set`.
- Fixed filters and params (e.g. `subsetId`, `locked`, `tz`) go into `tableSource` options, typed against the contract. Use `select` to map a response that is not `{ items, total }`. Cells that need the absolute row position read `table.options.meta.rowOffset`, which `ServerDataTable` sets from the page its rows came from.

### Key props

| Prop | Purpose |
| ---- | ------- |
| `source` | The contract-carrying fetcher from `src/lib/api.ts` |
| `pinnedColumns` | Required. How many leading columns stay in place when the table scrolls sideways (1–3) |
| `tableId` | Namespaces URL params when multiple tables share a page — e.g. `"run"` → `?run_userId=…` |
| `initialData` | Pre-seeds data to skip the first fetch; the component only re-fetches when filters/page change |
| `refreshKey` | Increment to imperatively trigger a re-fetch (e.g. after a delete) |
| `instanceKey` | Change when the data source identity changes without unmounting (e.g. a `scheduleId` prop changes) |
| `onDataChange` | Side-effect callback `(items, total)` — sync a count badge or parent state without lifting all data up |
| `initialCustomValues` | Pre-seed a filter value at mount when no URL param is present (e.g. current user pre-selected) |

### Sideways scrolling and pinned columns

The base `Table` always scrolls inside `SideScroll` (`src/components/ui/side-scroll.tsx`): edge fades where columns are hidden, and round arrows on the edge of the pinned columns, at the gap between rows nearest the middle of the screen.

- `DataTable` and `ServerDataTable` require `pinnedColumns` (1–3). Leaderboards and most tables of named things pin 2; item and admin tables pin 1; picker tables pin one more for the select column.
- Column meta `pinEnd: true` pins row actions to the right edge. The border appears only before the first end-pinned cell. Give the column `enableHiding: false` (or `serverActionCol`) and `className: 'w-0'`.
- Column meta `iconOnly: true` shows only the column's icon in the header, with the header text as a tooltip. Use it for columns that only hold an avatar (creator, user).
- Pinned cells are opaque, so they repeat the row's hover and selected tint through the `--row-tint` custom property (`src/index.css`). A raw `Table` that pins cells uses `pinnedCell` and `pinEndAt` from `components/ui/table.tsx` (see `PuzzleTable`); never write `sticky` on a cell by hand.

## Sentry

- **Captures:** JSON parse failures on 2xx responses (backend contract violation) and React render crashes via `Sentry.ErrorBoundary`
- **Does not capture:** 4xx or 5xx API errors — the backend already has them
- **User context:** set via `Sentry.setUser({ id })` when auth resolves in `src/context/auth.tsx`
- **Environment:** Vite's `import.meta.env.MODE` (typically `"development"` or `"production"`)
- **DSN:** `VITE_SENTRY_DSN` env var — Sentry is disabled when unset (local dev default)
