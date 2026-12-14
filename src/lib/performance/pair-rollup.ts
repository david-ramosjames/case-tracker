import { deliverableCredit } from "@/lib/performance/client-share";
import { isTrialScheduledDeliverable } from "@/lib/performance/lit-event-kind";
import { isExcludedDiscoveryCredit } from "@/lib/performance/discovery-rules";
import { pairDisplayName, pairsActiveOn } from "@/lib/performance/pairs";
import { type PairWeekCounts, type PairWeekRow } from "@/lib/performance/pair-metrics";
import { type PerformanceDeliverable, type PerformancePair } from "@/lib/performance/types";
import { weekEndFromStart } from "@/lib/performance/weeks";
import {
  weekPairDisplayName,
  type PerformanceWeekPair,
  type PerformanceWeekPairMetric,
} from "@/lib/performance/week-pairs";

export {
  PAIR_ATTORNEY_LIT_GOAL,
  PAIR_ATTORNEY_METRICS,
  PAIR_CHECK_METRICS,
  PAIR_CLOSING_METRICS,
  PAIR_PARALEGAL_METRICS,
  goalStatus,
  type GoalStatus,
  type PairAttorneyMetricKey,
  type PairClosingMetricKey,
  type PairParalegalMetricKey,
  type PairWeekCounts,
  type PairWeekRow,
} from "@/lib/performance/pair-metrics";

function emptyCounts(): PairWeekCounts {
  return {
    demand_sent: 0,
    lawsuit_filed: 0,
    discovery_responses: 0,
    lit_event_scheduled: 0,
    trial_scheduled: 0,
    deposition: 0,
    mediation: 0,
    hearing: 0,
    disengagement: 0,
    settlement: 0,
    disbursement: 0,
  };
}

function completedInWeek(item: PerformanceDeliverable, weekStart: string, weekEnd: string) {
  if (item.workflowStatus !== "done" || !item.completedAt) return false;
  const day = item.completedAt.slice(0, 10);
  return day >= weekStart && day <= weekEnd;
}

function metricKeyForDeliverable(item: PerformanceDeliverable): keyof PairWeekCounts | null {
  const type = item.deliverableType;
  if (type === "demand_sent") return "demand_sent";
  if (type === "lawsuit_filed") return "lawsuit_filed";
  if (type === "discovery_responses") {
    return isExcludedDiscoveryCredit(item) ? null : "discovery_responses";
  }
  if (type === "lit_event_scheduled") {
    return isTrialScheduledDeliverable(item) ? "trial_scheduled" : "lit_event_scheduled";
  }
  if (type === "deposition") return "deposition";
  if (type === "mediation") return "mediation";
  if (type === "hearing" || type === "hearing_trial") return "hearing";
  if (type === "disengagement") return "disengagement";
  if (type === "settlement") return "settlement";
  if (type === "disbursement") return "disbursement";
  return null;
}

/** Attorney attendance metrics — credit the attorney's seat even when the case paralegal differs. */
const ATTORNEY_LIT_METRIC_KEYS = new Set<keyof PairWeekCounts>([
  "deposition",
  "mediation",
  "hearing",
]);

/** Paralegal board metrics — credit the paralegal's seat even when the case attorney differs. */
const PARALEGAL_METRIC_KEYS = new Set<keyof PairWeekCounts>([
  "demand_sent",
  "lawsuit_filed",
  "discovery_responses",
  "lit_event_scheduled",
  "trial_scheduled",
]);

/**
 * Attribute a completion to a pair only when both attorney and paralegal match.
 * Used for closings; role-specific metrics seat by attorney or paralegal alone.
 */
export function findMatchingPair(
  pairs: PerformancePair[],
  attorneyContactId: string | null,
  paralegalContactId: string | null,
): PerformancePair | null {
  if (!attorneyContactId || !paralegalContactId) return null;
  return (
    pairs.find(
      (pair) =>
        pair.attorneyContactId === attorneyContactId && pair.paralegalContactId === paralegalContactId,
    ) ?? null
  );
}

/** Attorney lit completed: seat by attorney only (matches personal attorney boards). */
export function findAttorneySeatPair(
  pairs: PerformancePair[],
  attorneyContactId: string | null,
): PerformancePair | null {
  if (!attorneyContactId) return null;
  return pairs.find((pair) => pair.attorneyContactId === attorneyContactId) ?? null;
}

/** Paralegal metrics: seat by paralegal only (matches personal paralegal boards). */
export function findParalegalSeatPair(
  pairs: PerformancePair[],
  paralegalContactId: string | null,
): PerformancePair | null {
  if (!paralegalContactId) return null;
  return pairs.find((pair) => pair.paralegalContactId === paralegalContactId) ?? null;
}

function findMatchingWeekPair(
  pairs: PerformanceWeekPair[],
  attorneyContactId: string | null,
  paralegalContactId: string | null,
): PerformanceWeekPair | null {
  if (!attorneyContactId || !paralegalContactId) return null;
  return (
    pairs.find(
      (pair) =>
        !pair.isVacant &&
        pair.attorneyContactId === attorneyContactId &&
        pair.paralegalContactId === paralegalContactId,
    ) ?? null
  );
}

function findAttorneySeatWeekPair(
  pairs: PerformanceWeekPair[],
  attorneyContactId: string | null,
): PerformanceWeekPair | null {
  if (!attorneyContactId) return null;
  return (
    pairs.find((pair) => !pair.isVacant && pair.attorneyContactId === attorneyContactId) ?? null
  );
}

function findParalegalSeatWeekPair(
  pairs: PerformanceWeekPair[],
  paralegalContactId: string | null,
): PerformanceWeekPair | null {
  if (!paralegalContactId) return null;
  return (
    pairs.find((pair) => !pair.isVacant && pair.paralegalContactId === paralegalContactId) ?? null
  );
}

function pairForDeliverableMetric(
  pairs: PerformancePair[],
  item: PerformanceDeliverable,
  metric: keyof PairWeekCounts,
): PerformancePair | null {
  if (ATTORNEY_LIT_METRIC_KEYS.has(metric)) {
    return findAttorneySeatPair(pairs, item.attorneyUserId);
  }
  if (PARALEGAL_METRIC_KEYS.has(metric)) {
    return findParalegalSeatPair(pairs, item.assigneeUserId);
  }
  return findMatchingPair(pairs, item.attorneyUserId, item.assigneeUserId);
}

function weekPairForDeliverableMetric(
  pairs: PerformanceWeekPair[],
  item: PerformanceDeliverable,
  metric: keyof PairWeekCounts,
): PerformanceWeekPair | null {
  if (ATTORNEY_LIT_METRIC_KEYS.has(metric)) {
    return findAttorneySeatWeekPair(pairs, item.attorneyUserId);
  }
  if (PARALEGAL_METRIC_KEYS.has(metric)) {
    return findParalegalSeatWeekPair(pairs, item.assigneeUserId);
  }
  return findMatchingWeekPair(pairs, item.attorneyUserId, item.assigneeUserId);
}

/** Legacy effective-dated pairs rollup (still used when no week seats exist). */
export function buildPairWeekRollup(input: {
  weekStart: string;
  pairs: PerformancePair[];
  deliverables: PerformanceDeliverable[];
  nameById: Map<string, string>;
}): PairWeekRow[] {
  const weekEnd = weekEndFromStart(input.weekStart);
  const active = pairsActiveOn(input.pairs, input.weekStart);
  const rows = active.map((pair) => {
    const names = pairDisplayName(pair, input.nameById);
    const counts = emptyCounts();
    return {
      pairId: pair.id,
      label: names.label,
      attorneyName: names.attorney,
      paralegalName: names.paralegal,
      attorneyContactId: pair.attorneyContactId,
      paralegalContactId: pair.paralegalContactId,
      counts,
      attorneyLitTotal: 0,
      isVacant: false,
      countsSource: "live" as const,
    } satisfies PairWeekRow;
  });
  const byId = new Map(rows.map((row) => [row.pairId, row]));

  for (const item of input.deliverables) {
    if (!completedInWeek(item, input.weekStart, weekEnd)) continue;
    const metric = metricKeyForDeliverable(item);
    if (!metric) continue;
    const pair = pairForDeliverableMetric(active, item, metric);
    if (!pair) continue;
    const row = byId.get(pair.id);
    if (!row) continue;
    row.counts[metric] += deliverableCredit(item.deliverableType, item.clientNameSnapshot);
  }

  for (const row of rows) {
    row.attorneyLitTotal = row.counts.deposition + row.counts.mediation + row.counts.hearing;
  }

  return rows;
}

/**
 * Preferred rollup: per-week seats. Stored metrics (import/manual) win when present;
 * otherwise live deliverable completions fill the cells.
 */
export function buildWeekSeatRollup(input: {
  weekStart: string;
  weekPairs: PerformanceWeekPair[];
  metrics: PerformanceWeekPairMetric[];
  deliverables: PerformanceDeliverable[];
  nameById: Map<string, string>;
}): PairWeekRow[] {
  const weekEnd = weekEndFromStart(input.weekStart);
  const metricsByPair = new Map<string, Map<string, number>>();
  for (const metric of input.metrics) {
    if (!metricsByPair.has(metric.weekPairId)) metricsByPair.set(metric.weekPairId, new Map());
    metricsByPair.get(metric.weekPairId)!.set(metric.metricKey, metric.actualValue);
  }

  const rows = input.weekPairs.map((pair) => {
    const names = weekPairDisplayName(pair, input.nameById);
    const counts = emptyCounts();
    const stored = metricsByPair.get(pair.id);
    const countsSource: PairWeekRow["countsSource"] = stored && stored.size > 0 ? "import" : "live";
    if (stored) {
      for (const key of Object.keys(counts) as Array<keyof PairWeekCounts>) {
        if (stored.has(key)) counts[key] = stored.get(key) ?? 0;
      }
    }
    return {
      pairId: pair.id,
      label: names.label,
      attorneyName: names.attorney,
      paralegalName: names.paralegal,
      attorneyContactId: pair.attorneyContactId,
      paralegalContactId: pair.paralegalContactId,
      counts,
      attorneyLitTotal: 0,
      isVacant: pair.isVacant,
      countsSource,
    } satisfies PairWeekRow;
  });

  const byId = new Map(rows.map((row) => [row.pairId, row]));
  const needsLive = rows.some((row) => row.countsSource === "live" && !row.isVacant);

  if (needsLive) {
    for (const item of input.deliverables) {
      if (!completedInWeek(item, input.weekStart, weekEnd)) continue;
      const metric = metricKeyForDeliverable(item);
      if (!metric) continue;
      const pair = weekPairForDeliverableMetric(input.weekPairs, item, metric);
      if (!pair) continue;
      const row = byId.get(pair.id);
      if (!row || row.countsSource !== "live") continue;
      row.counts[metric] += deliverableCredit(item.deliverableType, item.clientNameSnapshot);
    }
  }

  for (const row of rows) {
    row.attorneyLitTotal = row.counts.deposition + row.counts.mediation + row.counts.hearing;
  }

  return rows;
}
