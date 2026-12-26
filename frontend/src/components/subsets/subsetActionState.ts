export const MIN_LOCK_PUZZLES = 5;

export type PrimaryAction = "save" | "fill" | "lock" | "schedule" | null;

export function statusHint({
  locked,
  isDirty,
  total,
  target,
  poolExhausted,
}: {
  locked: boolean;
  isDirty: boolean;
  total: number;
  target: number;
  poolExhausted: boolean;
}): string {
  if (locked) return "ready to use in a schedule.";
  if (isDirty) return "unsaved changes, save before filling.";
  if (total === 0) return "fill to sample puzzles from your configuration.";
  if (poolExhausted && total < target) return "no more eligible puzzles. Lock in, or loosen the configuration.";
  if (total < target) return "fill to top up to your target.";
  return "lock in to use this subset in a schedule.";
}

export function primaryAction({
  locked,
  isOwn,
  isDirty,
  total,
  target,
  poolExhausted,
}: {
  locked: boolean;
  isOwn: boolean;
  isDirty: boolean;
  total: number;
  target: number;
  poolExhausted: boolean;
}): PrimaryAction {
  if (locked) return "schedule";
  if (!isOwn) return null;
  if (isDirty) return "save";
  if (total < target && !poolExhausted) return "fill";
  if (total >= MIN_LOCK_PUZZLES) return "lock";
  return null;
}
