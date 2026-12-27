import { PageWrapper } from '../components/PageWrapper'
import { ignoreHandledError } from '../lib/noop'
import type * as React from "react";
import { useState, useEffect, useCallback, useLayoutEffect, useRef } from "react";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { toast } from "../lib/toast";
import { CalendarPlus, ChevronDown, Eraser, Lock, MoreHorizontal, Trash2 } from "lucide-react";
import { useAuth } from "../context/auth";
import {
  api,
  type Subset,
  type SubsetConfig,
  type SubsetStats as SubsetStatsType,
} from "../lib/api";
import { cn } from "../lib/utils";
import { SchedulesTable } from "../components/schedules/SchedulesTable";
import { Button, buttonVariants } from "../components/ui/button";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "../components/ui/tooltip";
import { StatusBadge } from "../components/StatusBadge";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "../components/ui/tabs";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "../components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "../components/ui/dropdown-menu";
import { useSetBreadcrumbTitle } from "../hooks/useSetBreadcrumbTitle";
import { SubsetStats } from "../components/subsets/SubsetStats";
import { PuzzleTable } from "../components/subsets/PuzzleTable";
import {
  SourceCompositionEditor,
  DEFAULT_LICHESS_ENTRY,
} from "../components/subsets/SourceCompositionEditor";
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from "../components/ui/collapsible";
import { ConceptIcon } from "../components/ConceptIcon";
import {
  MIN_LOCK_PUZZLES,
  primaryAction,
  statusHint,
  type PrimaryAction,
} from "../components/subsets/subsetActionState";

const DEFAULT_CONFIG: SubsetConfig = { sources: [DEFAULT_LICHESS_ENTRY] };

type PendingDialog = "clear" | "lock" | "delete" | null;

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

function WithTooltip({
  tip,
  children,
}: {
  tip: string | null;
  children: React.ReactElement;
}): React.ReactElement {
  if (!tip) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- keeps the tooltip reachable by keyboard while the wrapped button is disabled */}
        <span tabIndex={0}>{children}</span>
      </TooltipTrigger>
      <TooltipContent>{tip}</TooltipContent>
    </Tooltip>
  );
}

function UsedBySchedules({ subsetId }: { subsetId: number }): React.ReactElement {
  const [open, setOpen] = useState(true);
  const [count, setCount] = useState<number | null>(null);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="flex w-full items-center justify-between border-b pb-2.5 text-left"
        >
          <span className="flex items-center gap-2 text-sm font-medium">
            <ChevronDown
              className={cn(
                "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
                open && "rotate-180",
              )}
            />
            Used by{count !== null && count > 0 ? ` (${count})` : ""}
          </span>
          <span className="hidden text-xs text-muted-foreground sm:block">
            Schedules that use this subset
          </span>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="pt-4">
          <SchedulesTable subsetId={subsetId} onCountChange={setCount} />
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

export function SubsetPage(): React.ReactElement | null {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { subsetId } = useParams({ from: "/app/app-shell/subsets/$subsetId" });
  const id = parseInt(subsetId, 10);

  const [subset, setSubset] = useState<Subset | null>(null);
  const [pageLoading, setPageLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<string>("configuration");

  const [config, setConfig] = useState<SubsetConfig>(DEFAULT_CONFIG);
  const [savedConfig, setSavedConfig] = useState<SubsetConfig | null>(null);
  const isDirty = savedConfig === null || JSON.stringify(config) !== JSON.stringify(savedConfig);

  const [isSaving, setIsSaving] = useState(false);
  const [isFilling, setIsFilling] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [poolExhausted, setPoolExhausted] = useState(false);
  const [pendingDialog, setPendingDialog] = useState<PendingDialog>(null);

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

  const totalRef = useRef(total);
  useLayoutEffect(() => {
    totalRef.current = total;
  });

  const handleTotalChange = useCallback(
    (n: number): void => {
      if (n === totalRef.current) return;
      setTotal(n);
      setPoolExhausted(false);
      void loadStats(id);
      void refreshSubset();
    },
    [id, loadStats, refreshSubset],
  );

  useEffect(() => {
    if (!user) return;
    api.subsets
      .get(id)
      .then(async (s) => {
        setSubset(s);
        setConfig(configFromSubset(s));
        setSavedConfig(s.config ? configFromSubset(s) : null);
        setActiveTab(s.status === "locked" ? "insights" : "configuration");
        if (s.status !== "draft") {
          await loadStats(id);
        }
      })
      .catch(ignoreHandledError)
      .finally(() => { setPageLoading(false); });
  }, [id, user, loadStats]);

  const handleSave = async (): Promise<void> => {
    if (!subset) return;
    setIsSaving(true);
    try {
      const updated = await api.subsets.saveConfig(id, subset.puzzleCount, config);
      setSubset(updated);
      setSavedConfig(config);
      setPoolExhausted(false);
      toast.success("Configuration saved", {
        description: total > 0
          ? "Existing puzzles are kept. Fill samples new puzzles from this configuration."
          : "Fill to sample puzzles from this configuration.",
      });
    } catch {
    } finally {
      setIsSaving(false);
    }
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

  const handleClear = async (): Promise<void> => {
    setIsClearing(true);
    try {
      await api.subsets.clearTrainingItems(id);
      await refreshSubset();
      setStats(null);
      setTotal(0);
      setPoolExhausted(false);
      toast.success("Puzzles cleared", {
        description: "The configuration is kept. Fill to sample a fresh set.",
      });
    } catch {
    } finally {
      setIsClearing(false);
    }
  };

  const handleDelete = async (): Promise<void> => {
    try {
      await api.subsets.delete(id);
      toast.success("Subset deleted", { description: "The subset has been removed." });
      void navigate({ to: "/app" });
    } catch {
    }
  };

  const handleLock = async (): Promise<void> => {
    try {
      const updated = await api.subsets.lock(id);
      setSubset(updated);
      toast.success("Subset locked", {
        description: "This subset is now frozen and ready for scheduling.",
      });
    } catch {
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
  const hint = isOwn || locked ? statusHint({ locked, isDirty, total, target, poolExhausted }) : null;

  const variantFor = (action: Exclude<PrimaryAction, null>): "default" | "outline" =>
    primary === action ? "default" : "outline";

  let fillTip: string | null = null;
  if (isDirty) fillTip = "Save your changes first";
  else if (isFull) fillTip = "Subset is already at its target count";
  const lockTip = total < MIN_LOCK_PUZZLES ? `Need at least ${MIN_LOCK_PUZZLES} puzzles to lock` : null;

  return (
    <PageWrapper>
      <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className="flex items-center gap-2 text-xl font-semibold"><ConceptIcon concept="Subset" />{subset.name}</h1>
        <StatusBadge status={subset.status} />
        <span className="text-sm text-muted-foreground" aria-live="polite">
          <span className="tabular-nums">{locked ? plural(total, "puzzle") : `${total} / ${target} puzzles`}</span>
          {hint && ` — ${hint}`}
        </span>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="configuration">Configuration</TabsTrigger>
          <TabsTrigger value="puzzles">
            Puzzles{total > 0 ? ` (${total})` : ""}
          </TabsTrigger>
          <TabsTrigger value="insights">Insights</TabsTrigger>
        </TabsList>

        {(isOwn || locked) && (
          <div className="sticky top-0 z-20 -mx-4 mb-6 border-b bg-background px-4 py-3 sm:-mx-6 sm:px-6">
            <div className="flex flex-wrap items-center gap-2">
              {!locked && isOwn && (
                <>
                  <Button
                    size="sm"
                    variant={variantFor("save")}
                    onClick={() => void handleSave()}
                    disabled={!isDirty || isBusy}
                  >
                    {isSaving ? "Saving…" : "Save"}
                  </Button>

                  <WithTooltip tip={fillTip}>
                    <Button
                      size="sm"
                      variant={variantFor("fill")}
                      onClick={() => void handleFill()}
                      disabled={isDirty || isBusy || isFull}
                    >
                      {isFilling ? "Filling…" : "Fill"}
                    </Button>
                  </WithTooltip>

                  <WithTooltip tip={lockTip}>
                    <Button
                      size="sm"
                      variant={variantFor("lock")}
                      onClick={() => { setPendingDialog("lock"); }}
                      disabled={total < MIN_LOCK_PUZZLES || isBusy}
                    >
                      <Lock className="mr-1.5 h-3.5 w-3.5" />
                      Lock in
                    </Button>
                  </WithTooltip>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="sm" variant="ghost" className="px-2" aria-label="More actions" disabled={isBusy}>
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onSelect={() => { setPendingDialog("clear"); }}
                        disabled={total === 0}
                      >
                        <Eraser className="mr-2 h-3.5 w-3.5" />
                        Clear puzzles
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() => { setPendingDialog("delete"); }}
                        className="text-destructive focus:text-destructive"
                      >
                        <Trash2 className="mr-2 h-3.5 w-3.5" />
                        Delete subset
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              )}

              {locked && (
                <Link
                  to="/app/schedules/new"
                  search={{ subsetId: subset.id }}
                  className={cn(buttonVariants({ size: "sm" }), "gap-1.5")}
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  Create schedule
                </Link>
              )}
            </div>
          </div>
        )}

        <TabsContent value="configuration">
          {!locked && isOwn && (
            <div className="flex flex-col gap-3 pb-5">
              <p className="rounded-md border bg-muted/50 px-4 py-3 text-xs text-muted-foreground">
                Weights and distributions are preferences: we sample best effort and always try to fill to your target count.
                Excluded and Required themes are strict filters. If the eligible pool is smaller than the target, you get however many puzzles match.
                Saving a changed configuration keeps the puzzles you already have.
              </p>
            </div>
          )}

          {locked && (
            <div className="mb-4 flex items-center gap-2 rounded-md border px-4 py-3 text-sm text-muted-foreground">
              <Lock className="h-4 w-4 shrink-0" />
              This subset is locked. Configuration cannot be changed.
            </div>
          )}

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
        </TabsContent>

        <TabsContent value="puzzles">
          {total > 0 ? (
            <PuzzleTable
              subsetId={id}
              locked={locked}
              onTotalChange={handleTotalChange}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              No puzzles yet — fill the subset first.
            </p>
          )}
        </TabsContent>

        <TabsContent value="insights">
          <div className="flex flex-col gap-4">
            {stats ? (
              <SubsetStats stats={stats} />
            ) : (
              <p className="text-sm text-muted-foreground">
                No data yet — fill the subset first.
              </p>
            )}
            <UsedBySchedules subsetId={id} />
          </div>
        </TabsContent>
      </Tabs>

      <AlertDialog open={pendingDialog === "clear"} onOpenChange={(open) => { if (!open) setPendingDialog(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear all puzzles?</AlertDialogTitle>
            <AlertDialogDescription>
              All {plural(total, "puzzle")} will be removed from &quot;{subset.name}&quot;. The configuration is kept, so you can fill a fresh set afterwards.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleClear()}>Clear puzzles</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={pendingDialog === "lock"} onOpenChange={(open) => { if (!open) setPendingDialog(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Lock this subset?</AlertDialogTitle>
            <AlertDialogDescription>
              Locking is permanent. The subset will be frozen with its current {plural(total, "puzzle")} and cannot be modified.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleLock()}>Lock</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={pendingDialog === "delete"} onOpenChange={(open) => { if (!open) setPendingDialog(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this subset?</AlertDialogTitle>
            <AlertDialogDescription>
              &quot;{subset.name}&quot; and all its puzzles will be permanently removed. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleDelete()}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageWrapper>
  );
}
