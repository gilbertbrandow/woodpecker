import { PageWrapper } from '../components/PageWrapper'
import { ignoreHandledError } from '../lib/noop'
import type * as React from "react";
import { useState, useEffect, useCallback } from "react";
import { useNavigate, useParams } from "@tanstack/react-router";
import { toast } from "../lib/toast";
import { useAuth } from "../context/auth";
import {
  api,
  type Subset,
  type SubsetConfig,
  type SubsetStats as SubsetStatsType,
} from "../lib/api";
import { SchedulesTable } from "../components/schedules/SchedulesTable";
import { useSetBreadcrumbTitle } from "../hooks/useSetBreadcrumbTitle";
import { SubsetTrainingItemTable } from "../components/subsets/SubsetTrainingItemTable";
import {
  SourceCompositionEditor,
  DEFAULT_LICHESS_ENTRY,
} from "../components/subsets/SourceCompositionEditor";
import { primaryAction } from "../components/subsets/subsetActionState";
import { SubsetTabs, type SubsetTabsProps } from "./SubsetTabs";

const DEFAULT_CONFIG: SubsetConfig = { sources: [DEFAULT_LICHESS_ENTRY] };

function configFromSubset(s: Subset): SubsetConfig {
  if (!s.config) return DEFAULT_CONFIG;
  return {
    sources: s.config.sources,
    subsetRefs: s.config.subsetRefs,
    excludeSubsets: s.config.excludeSubsets,
  };
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export function SubsetPage(): React.ReactElement | null {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { subsetId } = useParams({ from: "/app/app-shell/subsets/$subsetId" });
  const id = parseInt(subsetId, 10);

  const [subset, setSubset] = useState<Subset | null>(null);
  const [pageLoading, setPageLoading] = useState(true);

  const [config, setConfig] = useState<SubsetConfig>(DEFAULT_CONFIG);
  const [savedConfig, setSavedConfig] = useState<SubsetConfig | null>(null);
  const isDirty = savedConfig === null || JSON.stringify(config) !== JSON.stringify(savedConfig);

  const [isSaving, setIsSaving] = useState(false);
  const [isFilling, setIsFilling] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [poolExhausted, setPoolExhausted] = useState(false);

  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<SubsetStatsType | null>(null);

  useSetBreadcrumbTitle(subset?.name, undefined, 'Subset');

  useEffect(() => {
    if (!authLoading && !user) {
      void navigate({ to: "/" });
    }
  }, [user, authLoading, navigate]);

  const loadStats = useCallback(async (subsetIdArg: number): Promise<void> => {
    const s = await api.subsets.getStats(subsetIdArg);
    setStats(s);
    setTotal(s.totalActive);
  }, []);

  const refreshSubset = useCallback(async (): Promise<void> => {
    const updated = await api.subsets.get(id);
    setSubset(updated);
  }, [id]);

  const handlePuzzlesChange = useCallback((): void => {
    setPoolExhausted(false);
    void loadStats(id);
    void refreshSubset();
  }, [id, loadStats, refreshSubset]);

  useEffect(() => {
    if (!user) return;
    api.subsets
      .get(id)
      .then(async (s) => {
        setSubset(s);
        setConfig(configFromSubset(s));
        setSavedConfig(s.config ? configFromSubset(s) : null);
        if (s.status !== "draft") {
          await loadStats(id);
        }
      })
      .catch(ignoreHandledError)
      .finally(() => { setPageLoading(false); });
  }, [id, user, loadStats]);

  const handleSave = async (quiet = false): Promise<boolean> => {
    if (!subset) return false;
    setIsSaving(true);
    try {
      const updated = await api.subsets.saveConfig(id, subset.puzzleCount, config);
      setSubset(updated);
      setSavedConfig(config);
      setPoolExhausted(false);
      if (!quiet) toast.success("Configuration saved", {
        description: total > 0
          ? "Existing puzzles are kept. Fill samples new puzzles from this configuration."
          : "Fill to sample puzzles from this configuration.",
      });
      return true;
    } catch {
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveAndFill = async (): Promise<void> => {
    if (isDirty && !(await handleSave(true))) return;
    await handleFill();
  };

  const handleFill = async (): Promise<void> => {
    if (!subset) return;
    setIsFilling(true);
    try {
      const result = await api.subsets.fill(id);
      await refreshSubset();
      await loadStats(id);
      const short = result.filled < result.requested;
      setPoolExhausted(short);
      if (short) {
        toast.warning("Not enough eligible puzzles", {
          description: `Added ${result.filled} of ${result.requested} requested puzzles.`,
        });
      } else {
        toast.success("Fill complete", {
          description: `Added ${plural(result.filled, "puzzle")}.`,
        });
      }
    } catch {
    } finally {
      setIsFilling(false);
    }
  };

  const handleClear = async (): Promise<boolean> => {
    setIsClearing(true);
    try {
      await api.subsets.clearTrainingItems(id);
      await refreshSubset();
      setStats(null);
      setTotal(0);
      setPoolExhausted(false);
      return true;
    } catch {
      return false;
    } finally {
      setIsClearing(false);
    }
  };

  const handleDelete = async (): Promise<boolean> => {
    try {
      await api.subsets.delete(id);
      void navigate({ to: "/app/subsets" });
      return true;
    } catch {
      return false;
    }
  };

  const handleLock = async (): Promise<boolean> => {
    try {
      const updated = await api.subsets.lock(id);
      setSubset(updated);
      return true;
    } catch {
      return false;
    }
  };

  if (authLoading || !user) return null;

  if (pageLoading) {
    return (
      <PageWrapper>
        <p className="text-sm text-muted-foreground">Loading…</p>
      </PageWrapper>
    );
  }

  if (!subset) {
    return (
      <PageWrapper>
        <p className="text-sm text-muted-foreground">Subset not found.</p>
      </PageWrapper>
    );
  }

  const locked = subset.status === "locked";
  const isOwn = subset.ownedBy.id === user.id;
  const isBusy = isSaving || isFilling || isClearing;
  const target = subset.puzzleCount;
  const isFull = total >= target;
  const primary = primaryAction({ locked, isOwn, isDirty, total, target, poolExhausted });

  const configEditor = (
          <SourceCompositionEditor
            value={{
              sources: config.sources,
              subsetRefs: config.subsetRefs ?? [],
            }}
            onChange={(v) => { setConfig((prev) => ({
                ...prev,
                sources: v.sources,
                subsetRefs: v.subsetRefs.length > 0 ? v.subsetRefs : undefined,
              })); }
            }
            excludeSubsets={config.excludeSubsets ?? []}
            onExcludeSubsetsChange={(v) => { setConfig((prev) => ({
                ...prev,
                excludeSubsets: v.length > 0 ? v : undefined,
              })); }
            }
            disabled={locked || !isOwn || isBusy}
          />
  );


  const props: SubsetTabsProps = {
    subset,
    locked,
    isOwn,
    total,
    isBusy,
    isFilling,
    isFull,
    primary,
    save: () => handleSave(true),
    saveAndFill: handleSaveAndFill,
    lock: handleLock,
    clear: handleClear,
    remove: handleDelete,
    configEditor,
    stats,
    puzzles: <SubsetTrainingItemTable subsetId={id} editable={isOwn && !locked} onPuzzlesChange={handlePuzzlesChange} />,
    usedBy: <SchedulesTable subsetId={id} emptyMessage="No schedules are built on this subset yet." />,
  };

  return <SubsetTabs p={props} />;
}
