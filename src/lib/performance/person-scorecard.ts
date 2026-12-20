import { isNotCompletedBoardDismiss } from "@/lib/performance/attorney-board";
import {
  attorneyCaseClosingsForWeek,
  type AttorneyCaseClosing,
} from "@/lib/performance/attorney-case-closings";
import { deliverableCredit } from "@/lib/performance/client-share";
import { isTrialScheduledDeliverable } from "@/lib/performance/lit-event-kind";
import { isExcludedDiscoveryCredit } from "@/lib/performance/discovery-rules";
import {
  ATTORNEY_SECTION_WEIGHTS,
  DEFAULT_ATTORNEY_TARGETS,
  DEFAULT_PARALEGAL_TARGETS,
  scoreAttorneyWeek,
  scoreParalegalWeek,
} from "@/lib/performance/scoring";
import { resolveTargetValue } from "@/lib/performance/target-resolve";
import {
  type PerformanceCommitment,
  type PerformanceDeliverable,
  type PerformanceTarget,
} from "@/lib/performance/types";
import { type CaseRecord } from "@/lib/types";
import {
  asDateText,
  formatWeekRangeLabel,
  isDateInWeek,
  mondayNoonCtForWeek,
  shiftWeekStart,
  weekEndFromStart,
} from "@/lib/performance/weeks";

export const PARALEGAL_SCORE_METRICS = [
  { key: "demand_sent" as const, label: "Demands Sent", group: "Pre-Lit", groupWeightLabel: "1/3" },
  {
    key: "lawsuit_filed" as const,
    label: "Lawsuits Filed",
    group: "Litigation",
    groupWeightLabel: "1/3",
  },
  {
    key: "discovery_responses" as const,
    label: "Discovery Responses Answered",
    group: "Litigation",
    groupWeightLabel: "1/3",
  },
  {
    key: "lit_event_scheduled" as const,
    label: "Lit Events Scheduled",
    group: "Scheduling",
    groupWeightLabel: "1/3",
    // Depo / mediation / hearing only — trial settings are tracked separately on firm activity.
  },
] as const;

export const ATTORNEY_SCORE_METRICS = [
  {
    key: "demand_sent" as const,
    label: "Demands Sent",
    group: "Pre-Lit",
    groupWeightLabel: "20%",
    countsTowardScore: true,
  },
  {
    key: "lawsuit_filed" as const,
    label: "Lawsuits Filed",
    group: "Litigation",
    groupWeightLabel: "40%",
    countsTowardScore: true,
  },
  {
    key: "lit_event_scheduled" as const,
    label: "Lit Events Scheduled",
    group: "Litigation",
    groupWeightLabel: "40%",
    countsTowardScore: true,
  },
  {
    key: "lit_completed_combined" as const,
    label: "Lit Events Completed",
    group: "Litigation",
    groupWeightLabel: "40%",
    countsTowardScore: true,
  },
  {
    key: "settlement" as const,
    label: "Settlements",
    group: "Closing",
    groupWeightLabel: "40%",
    countsTowardScore: true,
  },
  {
    key: "disbursement" as const,
    label: "Disbursements",
    group: "Closing",
    groupWeightLabel: "40%",
    countsTowardScore: true,
  },
  {
    key: "disengagement" as const,
    label: "Disengagements",
    group: "Closing",
    groupWeightLabel: "40%",
    countsTowardScore: false,
  },
] as const;

/** Metrics that have editable weekly targets (excludes display-only rows like Disengagements). */
export const ATTORNEY_TARGET_METRICS = ATTORNEY_SCORE_METRICS.filter((m) => m.countsTowardScore);

export type ParalegalMetricKey = (typeof PARALEGAL_SCORE_METRICS)[number]["key"];
export type AttorneyMetricKey = (typeof ATTORNEY_SCORE_METRICS)[number]["key"];
export type AttorneyTargetMetricKey = (typeof ATTORNEY_TARGET_METRICS)[number]["key"];

export type ScoreMetricRow = {
  key: string;
  label: string;
  group?: string;
  groupWeightLabel?: string;
  target: number | null;
  /** Primary value column: Actual (past weeks) or Committed (expected this week). */
  actual: number;
  /**
   * Live completions for the week (Expected this week only).
   * Lets Target / Committed / Done sit in one progressing view.
   */
  done?: number;
  ratio: number | null;
  countsTowardScore: boolean;
};

export type CountedCompletion = {
  id: string;
  metricKey: ParalegalMetricKey | AttorneyMetricKey;
  credit: number;
};

export type PersonWeekScorecard = {
  /** References to the board records that supplied the completed week's Actual column. */
  countedItems?: CountedCompletion[];
  hasImportedActuals?: boolean;
  weekStart: string;
  weekLabel: string;
  role: "paralegal" | "attorney";
  rows: ScoreMetricRow[];
  overall: number | null;
  /** Overall attainment from live Done counts (Expected this week). */
  doneOverall?: number | null;
};

export type PersonScorecardBundle = {
  lastWeek: PersonWeekScorecard;
  thisWeekExpected: PersonWeekScorecard;
  /** Prior completed weeks (oldest → newest), for browsing past scorecards. */
  completedWeeks: PersonWeekScorecard[];
  trend: Array<{ weekStart: string; weekLabel: string; overall: number | null }>;
};

function emptyParalegalCounts(): Record<ParalegalMetricKey, number> {
  return {
    demand_sent: 0,
    lawsuit_filed: 0,
    discovery_responses: 0,
    lit_event_scheduled: 0,
  };
}

function emptyAttorneyCounts(): Record<AttorneyMetricKey, number> {
  return {
    demand_sent: 0,
    lawsuit_filed: 0,
    lit_event_scheduled: 0,
    lit_completed_combined: 0,
    settlement: 0,
    disbursement: 0,
    disengagement: 0,
  };
}

function completedInWeek(item: PerformanceDeliverable, weekStart: string) {
  if (item.workflowStatus !== "done" || !item.completedAt) return false;
  const day = item.completedAt.slice(0, 10);
  return day >= weekStart && day <= weekEndFromStart(weekStart);
}

function creditFor(item: PerformanceDeliverable) {
  return deliverableCredit(item.deliverableType, item.clientNameSnapshot);
}

function paralegalMetric(item: PerformanceDeliverable): ParalegalMetricKey | null {
  const type = item.deliverableType;
  if (type === "demand_sent" || type === "lawsuit_filed") return type;
  if (type === "discovery_responses" && !isExcludedDiscoveryCredit(item)) return type;
  if (type === "lit_event_scheduled" && !isTrialScheduledDeliverable(item)) return type;
  return null;
}

function attorneyMetric(item: PerformanceDeliverable): AttorneyMetricKey | null {
  const type = item.deliverableType;
  if (type === "deposition" || type === "mediation" || type === "hearing" || type === "hearing_trial") {
    return "lit_completed_combined";
  }
  if (type === "settlement" || type === "disbursement" || type === "disengagement") return type;
  if (type === "demand_sent" || type === "lawsuit_filed") return type;
  if (type === "lit_event_scheduled" && !isTrialScheduledDeliverable(item)) return type;
  return null;
}

function addActual<K extends ParalegalMetricKey | AttorneyMetricKey>(
  counts: Record<K, number>,
  item: PerformanceDeliverable,
  metricKey: K | null,
  items?: CountedCompletion[],
) {
  if (!metricKey) return;
  const credit = creditFor(item);
  counts[metricKey] += credit;
  // Disengagements are displayed on the attorney card but carry no score.
  if (metricKey !== "disengagement") items?.push({ id: item.id, metricKey, credit });
}

function belongsToPerson(
  item: PerformanceDeliverable,
  personId: string,
  role: "paralegal" | "attorney",
) {
  return role === "attorney" ? item.attorneyUserId === personId : item.assigneeUserId === personId;
}

export function countParalegalCompletions(
  deliverables: PerformanceDeliverable[],
  personId: string,
  weekStart: string,
  items?: CountedCompletion[],
) {
  const counts = emptyParalegalCounts();
  for (const item of deliverables) {
    if (!belongsToPerson(item, personId, "paralegal")) continue;
    if (!completedInWeek(item, weekStart)) continue;
    addActual(counts, item, paralegalMetric(item), items);
  }
  return counts;
}

export function countAttorneyCompletions(
  deliverables: PerformanceDeliverable[],
  personId: string,
  weekStart: string,
  items?: CountedCompletion[],
  closings: AttorneyCaseClosing[] = [],
) {
  const counts = emptyAttorneyCounts();
  const coveredSettlements = new Set(
    closings.filter((closing) => closing.metricKey === "settlement").map((closing) => closing.caseId),
  );
  const coveredDisbursements = new Set(
    closings.filter((closing) => closing.metricKey === "disbursement").map((closing) => closing.caseId),
  );
  for (const item of deliverables) {
    if (!belongsToPerson(item, personId, "attorney")) continue;
    if (!completedInWeek(item, weekStart)) continue;
    if (item.deliverableType === "settlement" && item.caseId && coveredSettlements.has(item.caseId)) continue;
    if (item.deliverableType === "disbursement" && item.caseId && coveredDisbursements.has(item.caseId)) continue;
    addActual(counts, item, attorneyMetric(item), items);
  }
  for (const closing of closings) {
    counts[closing.metricKey] += closing.credit;
    items?.push({ id: closing.deliverable.id, metricKey: closing.metricKey, credit: closing.credit });
  }
  return counts;
}

function expectedCompletionDay(item: PerformanceDeliverable) {
  return (item.requestedCompletionDate ?? item.plannedDate ?? "").slice(0, 10);
}

/**
 * Expected this week = the board’s Committed plan, not completions-only.
 * Counts:
 * - anything with a non-cancelled commitment for this week (open or already done)
 * - open workflowStatus=committed rows (including roll-forward from earlier weeks)
 * - open backlog rows whose expected completion falls in this week
 */
function isExpectedForWeek(
  item: PerformanceDeliverable,
  committedIdsThisWeek: Set<string>,
  weekStart: string,
) {
  if (committedIdsThisWeek.has(item.id)) return true;
  if (item.workflowStatus === "done" || item.workflowStatus === "cancelled") return false;
  if (item.workflowStatus === "committed") return true;
  const expected = expectedCompletionDay(item);
  if (item.workflowStatus === "backlog" && expected && isDateInWeek(expected, weekStart)) {
    return true;
  }
  return false;
}

/** Expected = this week’s committed plan (matches My Work Committed, not Actual). */
export function countParalegalExpected(
  deliverables: PerformanceDeliverable[],
  commitments: PerformanceCommitment[],
  personId: string,
  weekStart: string,
) {
  const committedIds = new Set(
    commitments.filter((c) => c.weekStart === weekStart && c.outcome !== "cancelled").map((c) => c.deliverableId),
  );
  const counts = emptyParalegalCounts();
  for (const item of deliverables) {
    if (!belongsToPerson(item, personId, "paralegal")) continue;
    if (!isExpectedForWeek(item, committedIds, weekStart)) continue;
    addActual(counts, item, paralegalMetric(item));
  }
  return counts;
}

export function countAttorneyExpected(
  deliverables: PerformanceDeliverable[],
  commitments: PerformanceCommitment[],
  personId: string,
  weekStart: string,
) {
  const committedIds = new Set(
    commitments.filter((c) => c.weekStart === weekStart && c.outcome !== "cancelled").map((c) => c.deliverableId),
  );
  const counts = emptyAttorneyCounts();
  for (const item of deliverables) {
    if (!belongsToPerson(item, personId, "attorney")) continue;
    if (!isExpectedForWeek(item, committedIds, weekStart)) continue;
    addActual(counts, item, attorneyMetric(item));
  }
  return counts;
}

/**
 * Monday-noon CT freeze for attorney Expected/Committed scoring.
 * - Dismissed before Monday noon → out of the locked plan
 * - Dismissed at/after Monday noon → still counts (was in the meeting plan)
 * - DocketFlow rows first created after Monday noon → do not inflate locked Committed
 * - Before Monday noon, the plan is still live (open rows count; dismissals do not)
 */
export function countsTowardMondayNoonCommitted(
  item: PerformanceDeliverable,
  weekStart: string,
  now: Date = new Date(),
): boolean {
  const noon = mondayNoonCtForWeek(weekStart);
  const pastFreeze = now.getTime() >= noon.getTime();

  if (isNotCompletedBoardDismiss(item)) {
    const dismissedMs = Date.parse(asDateText(item.updatedAt) || item.createdAt || "");
    if (!Number.isFinite(dismissedMs)) return false;
    // Pre-noon dismiss was never locked into the Monday meeting plan.
    if (dismissedMs < noon.getTime()) return false;
    // Post-noon dismiss stays in the frozen Committed number.
    return pastFreeze;
  }

  if (!pastFreeze) return true;

  // After freeze: calendar rows created after Monday noon are live-list only.
  if (item.id.startsWith("docket:")) {
    const createdMs = Date.parse(asDateText(item.createdAt) || "");
    if (Number.isFinite(createdMs) && createdMs >= noon.getTime()) return false;
  }

  return true;
}

/**
 * Attorney Expected/Committed from the Output board’s Committed list.
 * Includes DocketFlow attendance synthetics + Results-plan disbursements that the
 * deliverable-only path misses — so the scorecard matches Committed for this week.
 * Applies the Monday-noon freeze (list can still show dismissals / late adds).
 */
export function countAttorneyExpectedFromBoard(
  boardCommitted: PerformanceDeliverable[],
  weekStart: string,
  now: Date = new Date(),
) {
  const counts = emptyAttorneyCounts();
  for (const item of boardCommitted) {
    if (!countsTowardMondayNoonCommitted(item, weekStart, now)) continue;
    addActual(counts, item, attorneyMetric(item));
  }
  return counts;
}

function resolveParalegalTargets(
  targets: PerformanceTarget[],
  personId: string,
  onDate: string,
): Record<ParalegalMetricKey, number> {
  const out = emptyParalegalCounts();
  for (const key of Object.keys(out) as ParalegalMetricKey[]) {
    out[key] = resolveTargetValue({
      targets,
      metricKey: key,
      onDate,
      userId: personId,
      role: "paralegal",
      periodGrain: "week",
    });
    if (out[key] === 0 && key in DEFAULT_PARALEGAL_TARGETS) {
      out[key] = DEFAULT_PARALEGAL_TARGETS[key];
    }
  }
  return out;
}

function resolveAttorneyTargets(
  targets: PerformanceTarget[],
  personId: string,
  onDate: string,
): Record<AttorneyTargetMetricKey, number> {
  const out = {
    demand_sent: 0,
    lawsuit_filed: 0,
    lit_event_scheduled: 0,
    lit_completed_combined: 0,
    settlement: 0,
    disbursement: 0,
  } satisfies Record<AttorneyTargetMetricKey, number>;

  for (const key of Object.keys(out) as AttorneyTargetMetricKey[]) {
    out[key] = resolveTargetValue({
      targets,
      metricKey: key,
      onDate,
      userId: personId,
      role: "attorney",
      periodGrain: "week",
    });
    if (out[key] === 0 && key in DEFAULT_ATTORNEY_TARGETS) {
      out[key] = DEFAULT_ATTORNEY_TARGETS[key];
    }
  }
  return out;
}

function scoreParalegalCounts(
  counts: Record<ParalegalMetricKey, number>,
  goals: Record<ParalegalMetricKey, number>,
) {
  return scoreParalegalWeek({
    actualDemands: counts.demand_sent,
    targetDemands: goals.demand_sent,
    actualLawsuit: counts.lawsuit_filed,
    targetLawsuit: goals.lawsuit_filed,
    actualDiscovery: counts.discovery_responses,
    targetDiscovery: goals.discovery_responses,
    actualLitEventsScheduled: counts.lit_event_scheduled,
    targetLitEventsScheduled: goals.lit_event_scheduled,
  });
}

function scoreAttorneyCounts(
  counts: Record<AttorneyMetricKey, number>,
  goals: Record<AttorneyTargetMetricKey, number>,
) {
  return scoreAttorneyWeek({
    actualDemands: counts.demand_sent,
    targetDemands: goals.demand_sent,
    actualLawsuit: counts.lawsuit_filed,
    targetLawsuit: goals.lawsuit_filed,
    actualLitEventsScheduled: counts.lit_event_scheduled,
    targetLitEventsScheduled: goals.lit_event_scheduled,
    actualLitCompleted: counts.lit_completed_combined,
    targetLitCompleted: goals.lit_completed_combined,
    actualSettlements: counts.settlement,
    targetSettlements: goals.settlement,
    actualDisbursements: counts.disbursement,
    targetDisbursements: goals.disbursement,
  });
}

function buildParalegalScorecard(
  weekStart: string,
  counts: Record<ParalegalMetricKey, number>,
  goals: Record<ParalegalMetricKey, number>,
  doneCounts?: Record<ParalegalMetricKey, number>,
): PersonWeekScorecard {
  const scored = scoreParalegalCounts(counts, goals);
  const doneScored = doneCounts ? scoreParalegalCounts(doneCounts, goals) : null;
  return {
    weekStart,
    weekLabel: formatWeekRangeLabel(weekStart),
    role: "paralegal",
    rows: PARALEGAL_SCORE_METRICS.map((m) => ({
      key: m.key,
      label: m.label,
      group: m.group,
      groupWeightLabel: m.groupWeightLabel,
      target: goals[m.key],
      actual: counts[m.key],
      done: doneCounts ? doneCounts[m.key] : undefined,
      ratio: goals[m.key] > 0 ? counts[m.key] / goals[m.key] : null,
      countsTowardScore: true,
    })),
    overall: scored.overall,
    doneOverall: doneScored?.overall ?? null,
  };
}

function buildAttorneyScorecard(
  weekStart: string,
  counts: Record<AttorneyMetricKey, number>,
  goals: Record<AttorneyTargetMetricKey, number>,
  doneCounts?: Record<AttorneyMetricKey, number>,
): PersonWeekScorecard {
  const scored = scoreAttorneyCounts(counts, goals);
  const doneScored = doneCounts ? scoreAttorneyCounts(doneCounts, goals) : null;

  const ratioByKey: Record<AttorneyTargetMetricKey, number | null> = {
    demand_sent: scored.demands,
    lawsuit_filed: scored.lawsuit,
    lit_event_scheduled: scored.litScheduled,
    lit_completed_combined: scored.litCompleted,
    settlement: scored.settlements,
    disbursement: scored.disbursements,
  };

  return {
    weekStart,
    weekLabel: formatWeekRangeLabel(weekStart),
    role: "attorney",
    rows: ATTORNEY_SCORE_METRICS.map((m) => {
      const countsTowardScore = m.countsTowardScore;
      return {
        key: m.key,
        label: m.label,
        group: m.group,
        groupWeightLabel: m.groupWeightLabel,
        target: countsTowardScore ? goals[m.key as AttorneyTargetMetricKey] : null,
        actual: counts[m.key],
        done: doneCounts ? doneCounts[m.key] : undefined,
        ratio: countsTowardScore ? ratioByKey[m.key as AttorneyTargetMetricKey] : null,
        countsTowardScore,
      };
    }),
    overall: scored.overall,
    doneOverall: doneScored?.overall ?? null,
  };
}

/**
 * Weekly actuals from Individual/Team pair seats (goals sheet backfill).
 * Used for 13-week attainment trend when deliverable history is sparse.
 */
export type HistoricWeekActuals = Partial<Record<string, number>>;

function paralegalCountsFromHistoric(historic: HistoricWeekActuals | undefined) {
  const counts = emptyParalegalCounts();
  if (!historic) return null;
  for (const key of Object.keys(counts) as ParalegalMetricKey[]) {
    counts[key] = Number(historic[key]) || 0;
  }
  return counts;
}

function attorneyCountsFromHistoric(historic: HistoricWeekActuals | undefined) {
  const counts = emptyAttorneyCounts();
  if (!historic) return null;
  for (const key of Object.keys(counts) as AttorneyMetricKey[]) {
    if (key === "lit_completed_combined") {
      counts.lit_completed_combined =
        (Number(historic.deposition) || 0) +
        (Number(historic.mediation) || 0) +
        (Number(historic.hearing) || 0) +
        (Number(historic.hearing_trial) || 0) +
        (Number(historic.lit_completed_combined) || 0);
      continue;
    }
    counts[key] = Number(historic[key]) || 0;
  }
  return counts;
}

export function buildPersonScorecardBundle(input: {
  role: "paralegal" | "attorney";
  personId: string;
  weekStart: string;
  lastWeekStart: string;
  deliverables: PerformanceDeliverable[];
  commitments: PerformanceCommitment[];
  targets: PerformanceTarget[];
  trendWeeks?: number;
  /** weekStart → metric actuals from performance_week_pairs (Individual sheet). */
  historicActualsByWeek?: Map<string, HistoricWeekActuals>;
  /**
   * Attorney Output board Committed rows for this week (DF lit + Results plan +
   * deliverables). When set, Expected uses this list so scoring matches the board.
   */
  attorneyBoardCommitted?: PerformanceDeliverable[];
  /** Case Tracker rows. Attorney settlements and disbursements count from sheet dates on these cases. */
  records?: CaseRecord[];
}): PersonScorecardBundle {
  const trendWeeks = input.trendWeeks ?? 13;
  const historic = input.historicActualsByWeek;

  function completedCard(ws: string): PersonWeekScorecard {
    const imported = historic?.get(ws);
    const countedItems: CountedCompletion[] = [];
    // Imported totals take precedence and cannot be attributed to individual board records.
    const details = { countedItems, hasImportedActuals: !!imported };
    if (input.role === "paralegal") {
      const counts = paralegalCountsFromHistoric(imported) ??
        countParalegalCompletions(input.deliverables, input.personId, ws, countedItems);
      const goals = resolveParalegalTargets(input.targets, input.personId, ws);
      return { ...buildParalegalScorecard(ws, counts, goals), ...details };
    }
    const counts = attorneyCountsFromHistoric(imported) ??
      countAttorneyCompletions(
        input.deliverables,
        input.personId,
        ws,
        countedItems,
        input.records ? attorneyCaseClosingsForWeek(input.records, input.personId, ws) : [],
      );
    const goals = resolveAttorneyTargets(input.targets, input.personId, ws);
    return { ...buildAttorneyScorecard(ws, counts, goals), ...details };
  }

  const completedWeeks: PersonWeekScorecard[] = [];
  for (let i = trendWeeks - 1; i > 0; i -= 1) {
    completedWeeks.push(completedCard(shiftWeekStart(input.weekStart, -i)));
  }
  const lastWeek = completedWeeks.find((w) => w.weekStart === input.lastWeekStart) ??
    completedCard(input.lastWeekStart);
  const history = {
    lastWeek,
    completedWeeks: completedWeeks.length > 0 ? completedWeeks : [lastWeek],
    trend: completedWeeks.map(({ weekStart, weekLabel, overall }) => ({ weekStart, weekLabel, overall })),
  };

  if (input.role === "paralegal") {
    const thisGoals = resolveParalegalTargets(input.targets, input.personId, input.weekStart);
    const expectedCounts = countParalegalExpected(
      input.deliverables,
      input.commitments,
      input.personId,
      input.weekStart,
    );
    const thisWeekDoneItems: CountedCompletion[] = [];
    const thisWeekDoneCounts = countParalegalCompletions(
      input.deliverables,
      input.personId,
      input.weekStart,
      thisWeekDoneItems,
    );
    return {
      ...history,
      thisWeekExpected: {
        ...buildParalegalScorecard(
          input.weekStart,
          expectedCounts,
          thisGoals,
          thisWeekDoneCounts,
        ),
        countedItems: thisWeekDoneItems,
      },
    };
  }

  const thisGoals = resolveAttorneyTargets(input.targets, input.personId, input.weekStart);
  const expectedCounts = input.attorneyBoardCommitted
    ? countAttorneyExpectedFromBoard(input.attorneyBoardCommitted, input.weekStart)
    : countAttorneyExpected(
        input.deliverables,
        input.commitments,
        input.personId,
        input.weekStart,
      );
  const thisWeekDoneItems: CountedCompletion[] = [];
  const thisWeekDoneCounts = countAttorneyCompletions(
    input.deliverables,
    input.personId,
    input.weekStart,
    thisWeekDoneItems,
    input.records ? attorneyCaseClosingsForWeek(input.records, input.personId, input.weekStart) : [],
  );
  return {
    ...history,
    thisWeekExpected: {
      ...buildAttorneyScorecard(
        input.weekStart,
        expectedCounts,
        thisGoals,
        thisWeekDoneCounts,
      ),
      countedItems: thisWeekDoneItems,
    },
  };
}

/** Sum several people's cards for the same week into one combined card (All view). */
function aggregateWeekCards(
  role: "paralegal" | "attorney",
  weekStart: string,
  cards: PersonWeekScorecard[],
): PersonWeekScorecard {
  const details = {
    countedItems: cards.flatMap((card) => card.countedItems ?? []),
    hasImportedActuals: cards.some((card) => card.hasImportedActuals),
  };
  const hasDone = cards.some((card) => card.rows.some((row) => row.done != null));
  if (role === "paralegal") {
    const counts = emptyParalegalCounts();
    const goals = emptyParalegalCounts();
    const done = emptyParalegalCounts();
    for (const card of cards) {
      for (const row of card.rows) {
        const key = row.key as ParalegalMetricKey;
        if (!(key in counts)) continue;
        counts[key] += row.actual;
        goals[key] += row.target ?? 0;
        done[key] += row.done ?? 0;
      }
    }
    return { ...buildParalegalScorecard(weekStart, counts, goals, hasDone ? done : undefined), ...details };
  }
  const counts = emptyAttorneyCounts();
  const done = emptyAttorneyCounts();
  const goals: Record<AttorneyTargetMetricKey, number> = {
    demand_sent: 0,
    lawsuit_filed: 0,
    lit_event_scheduled: 0,
    lit_completed_combined: 0,
    settlement: 0,
    disbursement: 0,
  };
  for (const card of cards) {
    for (const row of card.rows) {
      const key = row.key as AttorneyMetricKey;
      if (!(key in counts)) continue;
      counts[key] += row.actual;
      done[key] += row.done ?? 0;
      if (key in goals) goals[key as AttorneyTargetMetricKey] += row.target ?? 0;
    }
  }
  return { ...buildAttorneyScorecard(weekStart, counts, goals, hasDone ? done : undefined), ...details };
}

/** Combine per-person bundles (All view): targets, actuals, committed and done all summed. */
export function aggregatePersonScorecardBundles(
  role: "paralegal" | "attorney",
  bundles: PersonScorecardBundle[],
): PersonScorecardBundle {
  const first = bundles[0];
  if (!first) {
    const weekStart = "";
    const empty = aggregateWeekCards(role, weekStart, []);
    return { lastWeek: empty, thisWeekExpected: empty, completedWeeks: [empty], trend: [] };
  }
  const lastWeek = aggregateWeekCards(
    role,
    first.lastWeek.weekStart,
    bundles.map((b) => b.lastWeek),
  );
  const thisWeekExpected = aggregateWeekCards(
    role,
    first.thisWeekExpected.weekStart,
    bundles.map((b) => b.thisWeekExpected),
  );
  const completedWeeks = first.completedWeeks.map((week) =>
    aggregateWeekCards(
      role,
      week.weekStart,
      bundles.flatMap((b) => b.completedWeeks.filter((w) => w.weekStart === week.weekStart)),
    ),
  );
  return {
    lastWeek,
    thisWeekExpected,
    completedWeeks: completedWeeks.length > 0 ? completedWeeks : [lastWeek],
    trend:
      first.trend.length > 0
        ? completedWeeks.map((card) => ({
            weekStart: card.weekStart,
            weekLabel: card.weekLabel,
            overall: card.overall,
          }))
        : [],
  };
}

export function formatAttainmentPct(ratio: number | null) {
  if (ratio == null || !Number.isFinite(ratio)) return "—";
  return `${Math.round(ratio * 100)}%`;
}

export function formatSectionWeightLabel(label: string | undefined) {
  if (!label) return null;
  return label;
}

/** Expose attorney section weights for copy/help text. */
export { ATTORNEY_SECTION_WEIGHTS };
