import { PageWrapper } from '../components/PageWrapper'
import { ignoreHandledError } from '../lib/noop'
import type * as React from "react";
import { useState, useEffect } from "react";
import { useNavigate, useParams } from "@tanstack/react-router";
import { toast } from "../lib/toast";
import { useAuth } from "../context/auth";
import {
  api,
  ApiError,
  type Schedule,
  type ScheduleConfig,
  type ScheduleRunDef,
  type PuzzleOrder,
  type Subset,
} from "../lib/api";
import { ScheduleRunLeaderboard } from "../components/leaderboard/ScheduleRunLeaderboard";
import { ScheduleCalendar } from "../components/schedules/ScheduleCalendar";
import { schedulePlan } from "../lib/schedulePlan";
import { TrainingTable } from "../components/participations/TrainingTable";
import { useActiveRun } from "../hooks/useActiveRun";
import { useSetBreadcrumbTitle } from "../hooks/useSetBreadcrumbTitle";
import { formatDuration } from "../components/schedules/DurationInput";
import { formatNumber } from "../lib/utils";
import { RunsEditor } from "../components/schedules/RunsEditor";
import { FailedPuzzlesField, PuzzleOrderField } from "../components/schedules/ScheduleOptions";
import { StatGroup } from "../components/StatGroup";
import { useMyTrainingForSchedule } from "../hooks/useMyTrainingForSchedule";
import { ScheduleTabs } from "./ScheduleTabs";
import { ConfigSection } from "../components/entity/EntityPage";

const MAX_RUNS = 20;

function buildConfig(
  runs: ScheduleRunDef[],
  puzzleOrder: PuzzleOrder,
  failedMode: "none" | "queue",
  maxRepeats: number,
): ScheduleConfig {
  return {
    runs,
    puzzle_order: puzzleOrder,
    failed_repetition:
      failedMode === "queue"
        ? { mode: "queue", max_repeats: maxRepeats }
        : { mode: "none" },
  };
}


export function SchedulePage(): React.ReactElement | null {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { scheduleId } = useParams({ from: "/app/app-shell/schedules/$scheduleId" });
  const id = parseInt(scheduleId, 10);

  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [subset, setSubset] = useState<Subset | null>(null);
  const [pageLoading, setPageLoading] = useState(true);

  const [runs, setRuns] = useState<ScheduleRunDef[]>([]);
  const [puzzleOrder, setPuzzleOrder] = useState<PuzzleOrder>("random");
  const [failedMode, setFailedMode] = useState<"none" | "queue">("none");
  const [maxRepeats, setMaxRepeats] = useState(2);
  const [isDirty, setIsDirty] = useState(false);

  const [isSaving, setIsSaving] = useState(false);


  const [enrolling, setEnrolling] = useState(false)

  const [planStart] = useState(() => new Date());


  useSetBreadcrumbTitle(schedule?.name, undefined, 'Schedule')
  const { data: activeRun } = useActiveRun()
  const { myTraining, reload: reloadMyTraining } = useMyTrainingForSchedule(id, schedule?.status === "locked")

  useEffect(() => {
    if (!authLoading && !user) {
      void navigate({ to: "/" });
    }
  }, [user, authLoading, navigate]);

  useEffect(() => {
    if (!user) return;
    api.schedules
      .get(id)
      .then((s) => {
        setSchedule(s);
        if (s.config) {
          setRuns(s.config.runs);
          setPuzzleOrder(s.config.puzzle_order);
          setFailedMode(s.config.failed_repetition.mode);
          setMaxRepeats(s.config.failed_repetition.max_repeats ?? 2);
        }
        setIsDirty(false);
        return api.subsets.get(s.subsetId);
      })
      .then((sub) => { setSubset(sub); })
      .catch(ignoreHandledError)
      .finally(() => { setPageLoading(false); });
  }, [id, user]);


  if (authLoading || !user) return null;

  if (pageLoading) {
    return (
      <PageWrapper>
        <p className="text-sm text-muted-foreground">Loading…</p>
      </PageWrapper>
    );
  }

  if (!schedule) {
    return (
      <PageWrapper>
        <p className="text-sm text-muted-foreground">Schedule not found.</p>
      </PageWrapper>
    );
  }

  const locked = schedule.status === "locked";
  const isOwn = schedule.createdBy.id === user.id;

  const canLock = runs.length > 0;

  const puzzleCount = subset?.puzzleCount ?? 0;
  const savedRuns = schedule.config?.runs ?? [];
  const savedHours = savedRuns.reduce((sum, r) => sum + r.target_hours + r.break_after_hours, 0);
  const savedDays = schedulePlan(savedRuns, puzzleCount, planStart);

  const markDirty = (): void => { setIsDirty(true); };

  const handleEnroll = async (): Promise<void> => {
    setEnrolling(true);
    try {
      const participation = await api.training.create(id);
      try {
        const run = await api.runs.start(participation.id, 0);
        void navigate({ to: "/app/runs/$runId/solve", params: { runId: String(run.id) } });
      } catch {
        void navigate({
          to: "/app/training/$trainingId",
          params: { trainingId: String(participation.id) },
        });
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) reloadMyTraining();
    } finally {
      setEnrolling(false);
    }
  };

  const handleDelete = async (): Promise<boolean> => {
    try {
      await api.schedules.delete(id);
      void navigate({ to: "/app/schedules" });
      return true;
    } catch {
      return false;
    }
  };

  const handleSave = async (): Promise<boolean> => {
    setIsSaving(true);
    try {
      const config = buildConfig(runs, puzzleOrder, failedMode, maxRepeats);
      const updated = await api.schedules.update(id, { config });
      setSchedule(updated);
      setIsDirty(false);
      return true;
    } catch {
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleLock = async (): Promise<boolean> => {
    try {
      if (isDirty) {
        setIsSaving(true);
        const config = buildConfig(runs, puzzleOrder, failedMode, maxRepeats);
        await api.schedules.update(id, { config });
        setIsDirty(false);
        setIsSaving(false);
      }
      const updated = await api.schedules.lock(id);
      setSchedule(updated);
      return true;
    } catch {
      setIsSaving(false);
      return false;
    }
  };

  const configSections = (
          <div className="flex flex-col gap-8">
        <ConfigSection title="Runs and breaks" description="Each run is one pass through every puzzle in the subset. Set how long each run lasts, and how long to rest before the next one.">
            <RunsEditor
              runs={runs}
              onChange={(next) => { setRuns(next); markDirty(); }}
              puzzleCount={puzzleCount}
              maxRuns={MAX_RUNS}
              editable={!locked}
              disabled={isSaving}
            />
          </ConfigSection>

        <ConfigSection title="Puzzle order" description="Controls the order puzzles are presented within each run.">
            <PuzzleOrderField
              value={puzzleOrder}
              onChange={(v) => { setPuzzleOrder(v); markDirty(); }}
              disabled={locked || isSaving}
            />
          </ConfigSection>

        <ConfigSection title="Failed puzzles" description="What happens when you fail a puzzle within a run.">
            <FailedPuzzlesField
              mode={failedMode}
              repeats={maxRepeats}
              onModeChange={(m) => { setFailedMode(m); markDirty(); }}
              onRepeatsChange={(n) => { setMaxRepeats(n); markDirty(); }}
              disabled={locked || isSaving}
            />
          </ConfigSection>
          </div>
  );

  const planStats = !savedDays.some((d) => d.puzzles > 0) ? (
    <p className="text-sm text-muted-foreground">No plan yet. Save at least one run, and fill the subset with puzzles.</p>
  ) : (
    <div className="flex flex-col gap-4">
      <StatGroup
        stats={[
          { label: 'Total attempts', value: formatNumber(puzzleCount * savedRuns.length) },
          { label: 'Total duration', value: formatDuration(savedHours) },
          { label: 'Active days', value: `${formatNumber(savedDays.filter((d) => d.puzzles > 0).length)} days` },
          { label: 'Peak daily demand', value: formatNumber(Math.round(Math.max(...savedDays.map((d) => d.puzzles)))), detail: 'puzzles a day' },
        ]}
      />
      <ScheduleCalendar runs={savedRuns} puzzleCount={puzzleCount} start={planStart} />
    </div>
  );

  return (
      <ScheduleTabs
        p={{
          schedule,
          subset,
          locked,
          isOwn,
          isDirty,
          isSaving,
          canLock,
          myTrainingId: myTraining === undefined ? undefined : (myTraining?.id ?? null),
          enrolling,
          onEnroll: () => void handleEnroll(),
          onSave: () => void handleSave().then((ok) => { if (ok) toast.success("Configuration saved", { description: "Your settings have been saved." }); }),
          lock: handleLock,
          remove: handleDelete,
          activeRun,
          configuration: configSections,
          plan: planStats,
          leaderboard: <ScheduleRunLeaderboard scheduleId={id} currentUserId={user.id} />,
          trainings: <TrainingTable tableId="trainings" scheduleId={id} hideSchedule />,
        }}
      />
  );
}
