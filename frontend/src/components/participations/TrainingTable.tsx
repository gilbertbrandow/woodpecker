import type * as React from "react";
import { useMemo } from "react";
import { useNavigate, Link } from "@tanstack/react-router";
import { formatDate } from "../../lib/utils";
import {
  Timer,
  TrendingUp,
  CalendarClock,
  TrendingDown,
  Clock,
  Coffee,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { StatusBadge, trainingStateToStatusValue } from "../StatusBadge";
import { ProgressBar } from "../ProgressBar";
import { UserAvatar } from "../UserAvatar";
import { ServerDataTable, serverCol, type ServerColumn } from "../ServerDataTable";
import { api, type AllTrainingSummary } from "../../lib/api";
import { useUserFilterSpec } from "../../hooks/useUserFilterSpec";
import { useSubsetFilterSpec } from "../../hooks/useSubsetFilterSpec";
import { useScheduleFilterSpec } from "../../hooks/useScheduleFilterSpec";
import { CONCEPT_ICONS, DATA_ICONS } from "../../lib/icons";
import { PROGRESS_TITLE, resolvedOf } from '../../lib/progressCopy'

const PAGE_SIZE = 20;

const STATUS_OPTIONS = {
  not_started: { label: "Not started", icon: <Timer className="h-3.5 w-3.5 text-gray-400" /> },
  active_run_on_track: { label: "On schedule", icon: <CalendarClock className="h-3.5 w-3.5 text-blue-600" /> },
  active_run_ahead: { label: "Ahead", icon: <TrendingUp className="h-3.5 w-3.5 text-green-600" /> },
  active_run_behind: { label: "Behind", icon: <TrendingDown className="h-3.5 w-3.5 text-yellow-600" /> },
  active_run_overdue: { label: "Run overdue", icon: <Clock className="h-3.5 w-3.5 text-red-600" /> },
  scheduled_break: { label: "On break", icon: <Coffee className="h-3.5 w-3.5 text-green-600" /> },
  overdue_to_start_next_run: { label: "Break overdue", icon: <Clock className="h-3.5 w-3.5 text-orange-500" /> },
  completed: { label: "Completed", icon: <CheckCircle2 className="h-3.5 w-3.5 text-green-600" /> },
  aborted: { label: "Aborted", icon: <XCircle className="h-3.5 w-3.5 text-red-600" /> },
}

interface TrainingTableProps {
  scheduleId?: number;
  hideSchedule?: boolean;
  tableId?: string;
}

export function TrainingTable({
  scheduleId,
  hideSchedule = false,
  tableId,
}: TrainingTableProps): React.ReactElement {
  const navigate = useNavigate();
  const userFilterSpec = useUserFilterSpec('userId');
  const subsetFilterSpec = useSubsetFilterSpec('subsetId');
  const scheduleFilterSpec = useScheduleFilterSpec('scheduleId');

  const columns = useMemo<ServerColumn<AllTrainingSummary>[]>(
    () => [
      serverCol({
        id: "user",
        accessorFn: (row) => row.user.displayName,
        header: "User",
        meta: { icon: DATA_ICONS.user, iconOnly: true },
        cell: ({ row }) => (
          <UserAvatar user={row.original.user} />
        ),
      }),
      serverCol({
        accessorKey: "status",
        header: "Status",
        meta: { icon: DATA_ICONS.status },
        cell: ({ row }) => (
          <StatusBadge
            status={trainingStateToStatusValue(
              row.original.trainingState.state,
            )}
          />
        ),
      }),
      serverCol({
        id: "progress",
        accessorFn: (row) =>
          row.totalPuzzles > 0 ? row.completedPuzzles / row.totalPuzzles : 0,
        header: PROGRESS_TITLE,
        meta: { icon: DATA_ICONS.progress },
        cell: ({ row }) => {
          const pct =
            row.original.totalPuzzles > 0
              ? Math.round(
                  (row.original.completedPuzzles / row.original.totalPuzzles) * 100,
                )
              : 0;
          return (
            <ProgressBar
              value={pct}
              tooltipLabel={resolvedOf(row.original.completedPuzzles, row.original.totalPuzzles)}
              className="w-28"
            />
          );
        },
      }),
      ...(!hideSchedule
        ? [serverCol<AllTrainingSummary>({
            id: "schedule",
            accessorFn: (row) => row.scheduleName,
            header: "Schedule",
            meta: { icon: CONCEPT_ICONS.Schedule },
            cell: ({ row }) => (
              <Link
                to="/app/schedules/$scheduleId"
                params={{ scheduleId: String(row.original.scheduleId) }}
                className="font-medium hover:underline"
                title={row.original.scheduleName}
                onClick={(e) => { e.stopPropagation(); }}
              >
                {row.original.scheduleName}
              </Link>
            ),
          }),
          serverCol<AllTrainingSummary>({
            id: "subset",
            accessorFn: (row) => row.subsetName,
            header: "Subset",
            meta: { icon: CONCEPT_ICONS.Subset },
            cell: ({ row }) => (
              <Link
                to="/app/subsets/$subsetId"
                params={{ subsetId: String(row.original.subsetId) }}
                className="font-medium hover:underline"
                title={row.original.subsetName}
                onClick={(e) => { e.stopPropagation(); }}
              >
                {row.original.subsetName}
              </Link>
            ),
          })]
        : []),
      serverCol({
        id: "startedAt",
        accessorFn: (row) => new Date(row.startedAt).getTime(),
        header: "Started",
        meta: { icon: DATA_ICONS.started },
        cell: ({ row }) => (
          <span className="text-muted-foreground">
            {formatDate(row.original.startedAt)}
          </span>
        ),
      }),
      serverCol({
        id: "completedAt",
        accessorFn: (row) =>
          row.completedAt ? new Date(row.completedAt).getTime() : 0,
        header: "Finished",
        meta: { icon: DATA_ICONS.finished },
        cell: ({ row }) => (
          <span className="text-muted-foreground">
            {row.original.completedAt ? formatDate(row.original.completedAt) : "—"}
          </span>
        ),
      }),
    ],
    [hideSchedule],
  );

  const source = useMemo(() => api.training.listAll({ scheduleId }), [scheduleId]);

  return (
    <ServerDataTable
      pinnedColumns={1}
      tableId={tableId}
      columns={columns}
      pageSize={PAGE_SIZE}
      instanceKey={scheduleId}
      filters={[
        userFilterSpec,
        subsetFilterSpec,
        ...(scheduleId === undefined ? [scheduleFilterSpec] : []),
        { type: 'multi', key: 'status' as const, label: 'Status', options: STATUS_OPTIONS, icon: DATA_ICONS.status },
        { type: 'date', key: 'startedAt', label: 'Started', icon: DATA_ICONS.started },
        { type: 'date', key: 'completedAt', label: 'Finished', icon: DATA_ICONS.finished },
        { type: 'search', key: 'q' },
      ]}
      source={source}
      onRowClick={(t) =>
        void navigate({
          to: "/app/training/$trainingId",
          params: { trainingId: String(t.id) },
        })
      }
      emptyMessage="No training sessions match your filters."
    />
  );
}
