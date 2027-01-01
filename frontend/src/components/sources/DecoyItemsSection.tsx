import type * as React from 'react'
import { useMemo } from 'react'
import { ExternalLink, Compass } from 'lucide-react'
import { api, type DecoyItem } from '../../lib/api'
import { ServerDataTable, serverCol, serverActionCol, type ServerColumn } from '../ServerDataTable'
import { DATA_ICONS } from '../../lib/icons'
import { useOpeningFilterSpec } from '../../hooks/useOpeningFilterSpec'

const OPENING_MAX_CHARS = 26

function PlayerCell({ name, title, elo }: { name: string; title: string | null; elo: number | null }): React.ReactElement {
  return (
    <span className="text-xs">
      {title && <span className="mr-1 font-semibold text-muted-foreground">{title}</span>}
      {name}
      {elo !== null && <span className="ml-1 tabular-nums text-muted-foreground">({elo})</span>}
    </span>
  )
}


const PAGE_SIZE = 20

const SOURCE = api.sources.decoys.items()

export function DecoyItemsSection(): React.ReactElement {
  const openingFilterSpec = useOpeningFilterSpec('opening')

  const columns = useMemo<ServerColumn<DecoyItem>[]>(() => [
    serverCol({
      id: 'position',
      header: 'Position',
      meta: { icon: DATA_ICONS.positional },
      cell: ({ row }) => {
        const { moveNumber, fen } = row.original
        const sideToMove = fen.split(' ')[1] === 'w' ? 'White' : 'Black'
        return (
          <span className="text-xs tabular-nums text-muted-foreground whitespace-nowrap">
            Move {moveNumber} · <span className="text-foreground">{sideToMove}</span>
          </span>
        )
      },
    }),
    serverCol({
      id: 'white',
      header: 'White',
      meta: { icon: DATA_ICONS.user },
      cell: ({ row }) => {
        const g = row.original.game
        if (!g) return <span className="text-xs text-muted-foreground">—</span>
        return <PlayerCell name={g.white} title={g.whiteTitle} elo={g.whiteElo} />
      },
    }),
    serverCol({
      id: 'black',
      header: 'Black',
      meta: { icon: DATA_ICONS.user },
      cell: ({ row }) => {
        const g = row.original.game
        if (!g) return <span className="text-xs text-muted-foreground">—</span>
        return <PlayerCell name={g.black} title={g.blackTitle} elo={g.blackElo} />
      },
    }),
    serverCol({
      id: 'opening',
      header: 'Opening',
      meta: { icon: Compass },
      cell: ({ row }) => {
        const o = row.original.opening
        if (!o) return <span className="text-xs text-muted-foreground">—</span>
        const label =
          o.displayName.length > OPENING_MAX_CHARS
            ? o.displayName.slice(0, OPENING_MAX_CHARS - 1) + '…'
            : o.displayName
        return <span className="text-xs text-muted-foreground">{label}</span>
      },
    }),
    serverActionCol({
      id: 'link',
      header: '',
      cell: ({ row }) => {
        const url = row.original.analysisUrl
        if (!url) return null
        return (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted-foreground hover:text-foreground"
            aria-label="View position on Lichess"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )
      },
    }),
  ], [])


  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm font-semibold">Example puzzles</p>
      <ServerDataTable
        pinnedColumns={2}
        tableId="decoy"
        columns={columns}
        pageSize={PAGE_SIZE}
        filters={[openingFilterSpec]}
        source={SOURCE}
        emptyMessage="No puzzles match these filters."
      />
    </div>
  )
}
