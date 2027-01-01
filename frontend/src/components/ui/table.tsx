import type * as React from 'react'
import { cn } from '../../lib/utils'
import { PIN_END_ATTR, PIN_START_ATTR, SideScroll } from './side-scroll'

const Table = ({ className, ref, ...props }: React.HTMLAttributes<HTMLTableElement> & { ref?: React.Ref<HTMLTableElement> }) => (
    <SideScroll className="w-full">
      <table ref={ref} className={cn('w-full caption-bottom text-sm', className)} {...props} />
    </SideScroll>
  )
Table.displayName = 'Table'

const TableHeader = ({ className, ref, ...props }: React.HTMLAttributes<HTMLTableSectionElement> & { ref?: React.Ref<HTMLTableSectionElement> }) => (
  <thead ref={ref} className={cn('[&_tr]:border-b', className)} {...props} />
)
TableHeader.displayName = 'TableHeader'

const TableBody = ({ className, ref, ...props }: React.HTMLAttributes<HTMLTableSectionElement> & { ref?: React.Ref<HTMLTableSectionElement> }) => (
  <tbody ref={ref} className={cn('[&_tr:last-child]:border-0', className)} {...props} />
)
TableBody.displayName = 'TableBody'

const TableRow = ({ className, ref, ...props }: React.HTMLAttributes<HTMLTableRowElement> & { ref?: React.Ref<HTMLTableRowElement> }) => (
    <tr
      ref={ref}
      className={cn('border-b transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted', className)}
      {...props}
    />
  )
TableRow.displayName = 'TableRow'

const TableHead = ({ className, ref, ...props }: React.ThHTMLAttributes<HTMLTableCellElement> & { ref?: React.Ref<HTMLTableCellElement> }) => (
  <th
    ref={ref}
    className={cn(
      'h-10 px-3 text-left align-middle text-xs font-medium text-muted-foreground [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]',
      className,
    )}
    {...props}
  />
)
TableHead.displayName = 'TableHead'

const TableCell = ({ className, ref, ...props }: React.TdHTMLAttributes<HTMLTableCellElement> & { ref?: React.Ref<HTMLTableCellElement> }) => (
  <td
    ref={ref}
    className={cn(
      'px-3 py-2.5 align-middle [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]',
      className,
    )}
    {...props}
  />
)
TableCell.displayName = 'TableCell'

const ROW_TINT =
  'bg-background bg-[image:linear-gradient(var(--row-tint),var(--row-tint))] transition-[--row-tint] [--row-tint:transparent] [@media(hover:hover)]:[tr:hover>&]:[--row-tint:hsl(var(--muted)/0.5)] [tr[class~="bg-muted/50"]>&]:[--row-tint:hsl(var(--muted)/0.5)] [tr[class~=bg-muted]>&]:[--row-tint:hsl(var(--muted))] [tr[data-state=selected]>&]:[--row-tint:hsl(var(--muted))]'

const PIN_LEFT = ['left-0', 'left-[var(--pin-left-1)]', 'left-[var(--pin-left-2)]'] as const

type PinnedColumnCount = 1 | 2 | 3

type PinEnd = 'none' | 'first' | 'rest'

interface PinnedCellProps {
  className?: string
  'data-side-scroll-pin'?: 'start' | 'end'
}

function pinEndAt(columns: readonly { columnDef: { meta?: { pinEnd?: boolean } } }[], index: number): PinEnd {
  if (columns.at(index)?.columnDef.meta?.pinEnd !== true) return 'none'
  return index > 0 && columns.at(index - 1)?.columnDef.meta?.pinEnd === true ? 'rest' : 'first'
}

function pinnedCell(index: number, pinnedColumns: number, pinEnd: PinEnd): PinnedCellProps {
  if (pinEnd !== 'none') {
    const first = pinEnd === 'first'
    return {
      ...(first ? PIN_END_ATTR : {}),
      className: cn('sticky right-0 z-[1]', ROW_TINT, first && 'group-data-[more-end=true]/side-scroll:shadow-[inset_1px_0_0_hsl(var(--border))]'),
    }
  }
  if (index >= pinnedColumns) return {}
  const last = index === pinnedColumns - 1
  return {
    ...(last ? PIN_START_ATTR : {}),
    className: cn('sticky z-[1]', PIN_LEFT[index], ROW_TINT, last && 'group-data-[more-start=true]/side-scroll:shadow-[inset_-1px_0_0_hsl(var(--border))]'),
  }
}

function pinOffsetVars(widths: number[]): React.CSSProperties {
  const vars: Record<string, string> = {}
  let left = 0
  widths.slice(0, PIN_LEFT.length - 1).forEach((width, i) => {
    left += width
    vars[`--pin-left-${String(i + 1)}`] = `${String(left)}px`
  })
  return vars
}

export { pinEndAt, pinnedCell, pinOffsetVars, type PinnedColumnCount }
export { Table, TableHeader, TableBody, TableRow, TableHead, TableCell }
