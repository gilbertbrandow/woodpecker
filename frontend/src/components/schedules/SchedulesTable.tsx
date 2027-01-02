import * as React from "react";
import { useCallback, useRef, useState } from "react";
import { useServerTable } from "../../hooks/useServerTable";
import { useNavigate, Link } from "@tanstack/react-router";
import { Loader2, Trash2, PencilLine, Lock, Activity } from "lucide-react";
import { formatDate } from "../../lib/utils";
import { UserAvatar } from "../UserAvatar";
import { StatusBadge } from "../StatusBadge";
import { useAuth } from "../../context/auth";
import { ServerDataTable, serverCol, serverActionCol, type ServerColumn } from "../ServerDataTable";
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from "../ui/alert-dialog";
import type { ScheduleSummary } from "../../lib/api";
import { api } from "../../lib/api";
import { useUserFilterSpec } from "../../hooks/useUserFilterSpec";
import { useSubsetFilterSpec } from "../../hooks/useSubsetFilterSpec";
import { formatDuration } from "./DurationInput";
import { toast } from "../../lib/toast";
import { CONCEPT_ICONS, DATA_ICONS } from "../../lib/icons";

const PAGE_SIZE = 20;

const STATUS_OPTIONS = {
  draft: { label: "Draft", icon: <PencilLine className="h-3.5 w-3.5 text-muted-foreground" /> },
  locked: { label: "Locked", icon: <Lock className="h-3.5 w-3.5 text-violet-600" /> },
}

interface SchedulesTableProps {
  subsetId?: number;
  onCountChange?: (count: number) => void;
  tableId?: string;
  // Picker mode: rows act as radio buttons instead of navigating.
  selectedId?: number | null;
  onSelect?: (item: ScheduleSummary | null) => void;
  emptyMessage?: React.ReactNode;
}

export function SchedulesTable({
  subsetId,
  onCountChange,
  tableId,
  selectedId,
  onSelect,
  emptyMessage,
}: SchedulesTableProps): React.ReactElement {
  const { user } = useAuth();
  const navigate = useNavigate();
  const userFilterSpec = useUserFilterSpec('userId', 'Creator');
  const subsetFilterSpec = useSubsetFilterSpec('subsetId', 'Subset');
  const pickerMode = onSelect !== undefined;

  const [deletingId, setDeletingId] = useState<number | null>(null);
  const { refreshKey, refetch } = useServerTable();


  const blockNavRef = useRef(false);

  const handleDelete = useCallback(async (item: ScheduleSummary): Promise<void> => {
    setDeletingId(item.id);
    blockNavRef.current = true;
    try {
      await api.schedules.delete(item.id);
      toast.success("Schedule deleted", { description: `"${item.name}" has been removed.` });
      refetch();
    } finally {
      setDeletingId(null);
      setTimeout(() => { blockNavRef.current = false; }, 300);
    }
  }, [refetch]);

  const columns = React.useMemo<ServerColumn<ScheduleSummary>[]>(() => {
    const cols: ServerColumn<ScheduleSummary>[] = []

    if (pickerMode) {
      cols.push(serverActionCol({
        id: "select",
        header: "",
        cell: ({ row }) => (
          <div className="h-4 w-4 shrink-0 rounded-full border border-primary flex items-center justify-center">
            {row.original.id === selectedId && (
              <div className="h-2.5 w-2.5 rounded-full bg-primary" />
            )}
          </div>
        ),
      }))
    }

    cols.push(serverCol({
      id: "creator",
      accessorFn: (row) => row.createdBy.displayName,
      header: "Creator",
      meta: { icon: DATA_ICONS.user, iconOnly: true },
      cell: ({ row }) => (
        <UserAvatar user={row.original.createdBy} />
      ),
    }))

    cols.push(serverCol({
      accessorKey: "name",
      header: "Name",
      meta: { icon: DATA_ICONS.name },
      cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
    }))

    if (!pickerMode) {
      cols.push(serverCol({
        accessorKey: "status",
        header: "Status",
        meta: { icon: DATA_ICONS.status },
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      }))
    }

    if (subsetId === undefined) {
      cols.push(serverCol({
        id: "subset",
        accessorFn: (row) => row.subsetName,
        header: "Subset",
        meta: { icon: CONCEPT_ICONS.Subset },
        cell: ({ row }) => (
          <Link
            to="/app/subsets/$subsetId"
            params={{ subsetId: String(row.original.subsetId) }}
            className="text-sm text-muted-foreground hover:underline"
            title={row.original.subsetName}
            onClick={(e) => { e.stopPropagation(); }}
          >
            {row.original.subsetName}
          </Link>
        ),
      }))

      cols.push(serverCol({
        accessorKey: "subsetPuzzleCount",
        header: "Puzzles",
        meta: { icon: DATA_ICONS.puzzles },
        cell: ({ row }) => (
          <span className="tabular-nums text-muted-foreground">{row.original.subsetPuzzleCount}</span>
        ),
      }))
    }

    cols.push(serverCol({
      accessorKey: "runCount",
      header: "Runs",
      meta: { icon: CONCEPT_ICONS.Run },
      cell: ({ row }) => (
        <span className="tabular-nums text-muted-foreground">
          {row.original.runCount > 0 ? row.original.runCount : "—"}
        </span>
      ),
    }))

    cols.push(serverCol({
      accessorKey: "totalHours",
      header: "Duration",
      meta: { icon: DATA_ICONS.time },
      cell: ({ row }) => (
        <span className="tabular-nums text-muted-foreground">
          {row.original.totalHours > 0 ? formatDuration(row.original.totalHours) : "—"}
        </span>
      ),
    }))

    cols.push(serverCol({
      id: "date",
      accessorFn: (row) =>
        row.lockedAt ? new Date(row.lockedAt).getTime() : new Date(row.createdAt).getTime(),
      header: "Date",
      meta: { icon: DATA_ICONS.started },
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {formatDate(row.original.lockedAt ?? row.original.createdAt)}
        </span>
      ),
    }))

    if (!pickerMode) {
      cols.push(serverActionCol({
        id: "actions",
        header: "",
        cell: ({ row }) => {
          const canDelete = row.original.createdBy.id === user?.id && row.original.status !== 'locked';
          if (!canDelete) return null;
          return (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <button
                  type="button"
                  disabled={deletingId !== null}
                  className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
                  aria-label="Delete schedule"
                  onClick={(e) => { e.stopPropagation(); }}
                >
                  {deletingId === row.original.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete schedule?</AlertDialogTitle>
                  <AlertDialogDescription>
                    &ldquo;{row.original.name}&rdquo; will be permanently removed. This cannot be
                    undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => void handleDelete(row.original)}>
                    Delete
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          );
        },
      }))
    }

    return cols
     
  }, [user, selectedId, pickerMode, deletingId, handleDelete, subsetId]);

  const source = React.useMemo(() => api.schedules.list({ locked: pickerMode, subsetId }), [pickerMode, subsetId]);

  return (
    <ServerDataTable
      pinnedColumns={pickerMode ? 3 : 2}
      tableId={pickerMode ? false : tableId}
      columns={columns}
      pageSize={pickerMode ? 10 : PAGE_SIZE}
      refreshKey={refreshKey}
      instanceKey={subsetId ?? 'all'}
      filters={[
        userFilterSpec,
        ...(subsetId === undefined && !pickerMode ? [subsetFilterSpec] : []),
        ...(!pickerMode ? [
          { type: 'multi' as const, key: 'status' as const, label: 'Status', options: STATUS_OPTIONS, icon: Activity },
        ] : []),
        { type: 'date', key: 'date', label: 'Date', icon: DATA_ICONS.started },
        { type: 'range', key: 'runCount', label: 'Runs', min: 0, max: 10, step: 1, icon: CONCEPT_ICONS.Run, formatValue: (v: number) => v >= 10 ? '10+' : String(v) },
        { type: 'range', key: 'puzzleCount', label: 'Puzzles', min: 0, max: 1000, step: 25, icon: DATA_ICONS.puzzles, formatValue: (v: number) => v >= 1000 ? '1000+' : String(v) },
        { type: 'search', key: 'q' },
      ]}
      source={source}
      onDataChange={(_, total) => onCountChange?.(total)}
      onRowClick={(schedule) => {
        if (pickerMode) {
          onSelect(schedule.id === selectedId ? null : schedule);
          return;
        }
        if (blockNavRef.current) return;
        void navigate({
          to: "/app/schedules/$scheduleId",
          params: { scheduleId: String(schedule.id) },
        });
      }}
      getRowClassName={pickerMode ? (row) => row.id === selectedId ? 'bg-muted' : '' : undefined}
      emptyMessage={emptyMessage ?? (pickerMode ? 'No locked schedules match your filters.' : 'No schedules match your filters.')}
    />
  );
}
