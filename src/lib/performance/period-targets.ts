import { type PerformanceTarget } from "@/lib/performance/types";

export type PeriodGrain = "month" | "quarter";

/** First day of the period after `effectiveFrom` (YYYY-MM-01). */
export function nextPeriodStart(effectiveFrom: string, grain: PeriodGrain): string {
  const [year, month] = effectiveFrom.split("-").map(Number);
  if (grain === "month") {
    if (month === 12) return `${year + 1}-01-01`;
    return `${year}-${String(month + 1).padStart(2, "0")}-01`;
  }
  const nextMonth = month + 3;
  if (nextMonth > 12) return `${year + 1}-01-01`;
  return `${year}-${String(nextMonth).padStart(2, "0")}-01`;
}

export function targetCoversDate(target: PerformanceTarget, onDate: string) {
  if (target.effectiveFrom > onDate) return false;
  if (target.effectiveTo && target.effectiveTo <= onDate) return false;
  return true;
}

export type PeriodTargetWrite = {
  updateExistingId: string | null;
  insert: {
    effectiveFrom: string;
    effectiveTo: string | null;
  } | null;
  closeEarlier: Array<{ id: string; effectiveTo: string }>;
};

/**
 * Plan a period-specific firm goal.
 * An earlier open goal ends when the new period starts. A later goal caps the new row.
 */
export function planFirmPeriodTarget(input: {
  targets: PerformanceTarget[];
  metricKey: string;
  periodGrain: PeriodGrain;
  effectiveFrom: string;
}): PeriodTargetWrite {
  const firm = input.targets.filter(
    (target) =>
      target.metricKey === input.metricKey &&
      target.periodGrain === input.periodGrain &&
      target.scope === "firm",
  );
  const existing = firm.find((target) => target.effectiveFrom === input.effectiveFrom) ?? null;
  const later = firm
    .filter((target) => target.effectiveFrom > input.effectiveFrom)
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))[0];

  const closeEarlier = firm
    .filter(
      (target) =>
        target.id !== existing?.id &&
        target.effectiveFrom < input.effectiveFrom &&
        targetCoversDate(target, input.effectiveFrom),
    )
    .map((target) => ({ id: target.id, effectiveTo: input.effectiveFrom }));

  if (existing) {
    return { updateExistingId: existing.id, insert: null, closeEarlier };
  }

  return {
    updateExistingId: null,
    insert: {
      effectiveFrom: input.effectiveFrom,
      effectiveTo: later?.effectiveFrom ?? null,
    },
    closeEarlier,
  };
}
