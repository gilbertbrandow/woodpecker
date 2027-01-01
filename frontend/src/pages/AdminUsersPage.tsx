import type * as React from 'react'
import { useMemo } from 'react'
import { ShieldCheck, User } from 'lucide-react'
import { PageWrapper } from '../components/PageWrapper'
import { ServerDataTable, serverCol, type ServerColumn, type FiltersOf } from '../components/ServerDataTable'
import { UserAvatar } from '../components/UserAvatar'
import { Badge } from '../components/ui/badge'
import { api, type AdminUser } from '../lib/api'
import { formatDate } from '../lib/utils'
import { DATA_ICONS } from '../lib/icons'
import { FLAG_URL } from '../lib/countries'

const PAGE_SIZE = 20

const COLUMNS: ServerColumn<AdminUser>[] = [
  serverCol({
    accessorKey: 'displayName',
    header: 'User',
    meta: { icon: DATA_ICONS.user },
    cell: ({ row }) => (
      <div className="flex items-center gap-2">
        <UserAvatar user={row.original} />
        <span className="font-medium">{row.original.displayName}</span>
      </div>
    ),
  }),
  serverCol({
    accessorKey: 'lichessUsername',
    header: 'Lichess username',
    meta: { icon: DATA_ICONS.lichessUsername },
    cell: ({ row }) => (
      <span className="text-muted-foreground">{row.original.lichessUsername}</span>
    ),
  }),
  serverCol({
    accessorKey: 'countryCode',
    header: 'Country',
    meta: { icon: DATA_ICONS.user },
    cell: ({ row }) =>
      row.original.countryCode ? (
        <div className="flex items-center gap-1.5">
          <img
            src={FLAG_URL(row.original.countryCode)}
            alt={row.original.countryCode}
            className="h-3 w-auto"
          />
          <span className="text-muted-foreground text-sm">{row.original.countryCode}</span>
        </div>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  }),
  serverCol({
    accessorKey: 'createdAt',
    header: 'Joined',
    meta: { icon: DATA_ICONS.started },
    cell: ({ row }) => (
      <span className="tabular-nums text-muted-foreground">
        {formatDate(row.original.createdAt)}
      </span>
    ),
  }),
  serverCol({
    accessorKey: 'lastLoginAt',
    header: 'Last login',
    meta: { icon: DATA_ICONS.lastLogin },
    cell: ({ row }) => (
      <span className="tabular-nums text-muted-foreground">
        {row.original.lastLoginAt ? formatDate(row.original.lastLoginAt) : '—'}
      </span>
    ),
  }),
  serverCol({
    accessorKey: 'lastSeenAt',
    header: 'Last seen',
    meta: { icon: DATA_ICONS.lastSeen },
    cell: ({ row }) => (
      <span className="tabular-nums text-muted-foreground">
        {row.original.lastSeenAt ? formatDate(row.original.lastSeenAt) : '—'}
      </span>
    ),
  }),
  serverCol({
    id: 'role',
    header: 'Role',
    meta: { icon: DATA_ICONS.role },
    cell: ({ row }) =>
      row.original.isSuperAdmin ? (
        <Badge className="text-xs">Admin</Badge>
      ) : (
        <Badge variant="outline" className="text-xs text-muted-foreground">Default</Badge>
      ),
  }),
]

const SOURCE = api.admin.users()

export function AdminUsersPage(): React.ReactElement {
  const filters = useMemo<FiltersOf<typeof SOURCE>>(
    () => [
      { type: 'search' as const, key: 'q' as const },
      {
        type: 'multi' as const,
        key: 'role',
        label: 'Role',
        icon: DATA_ICONS.role,
        options: {
          admin: { label: 'Admin', icon: <ShieldCheck className="h-3.5 w-3.5 text-blue-600" /> },
          default: { label: 'Default', icon: <User className="h-3.5 w-3.5 text-muted-foreground" /> },
        },
      },
      { type: 'date' as const, key: 'createdAt', label: 'Joined', icon: DATA_ICONS.started },
      { type: 'date' as const, key: 'lastLoginAt', label: 'Last login', icon: DATA_ICONS.lastLogin },
      { type: 'date' as const, key: 'lastSeenAt', label: 'Last seen', icon: DATA_ICONS.lastSeen },
    ],
    [],
  )

  return (
    <PageWrapper className="flex flex-col gap-6">
      <h1 className="text-base font-semibold">Users</h1>
      <ServerDataTable
        pinnedColumns={1}
        source={SOURCE}
        columns={COLUMNS}
        pageSize={PAGE_SIZE}
        filters={filters}
        emptyMessage="No users found."
      />
    </PageWrapper>
  )
}
