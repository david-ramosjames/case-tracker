import { pages } from "./paging";
import { isEmployedDuringWeek } from "@/lib/performance/headcount";
import { listPerformanceStaffDates, staffDatesByContactId, type PerformanceStaffDates } from "@/lib/performance/staff-dates";
import { createPerformanceClient } from "@/lib/performance/db";
import { rowToDeliverable } from "@/lib/performance/deliverables";
import { historicActualsByWeekForPerson } from "@/lib/performance/person-historic-actuals";
import { buildPersonScorecardBundle, type HistoricWeekActuals } from "@/lib/performance/person-scorecard";
import { resolveTargetValue } from "@/lib/performance/target-resolve";
import { listPerformanceTargets } from "@/lib/performance/targets";
import { type PerformanceDeliverable, type PerformanceTarget } from "@/lib/performance/types";
import { rowToWeekPair, rowToWeekPairMetric } from "@/lib/performance/week-pairs";
import { shiftWeekStart, weekEndFromStart, weekStartMondayCt } from "@/lib/performance/weeks";
import { listWeekStartsInclusive, type WeekMetricBag } from "./compute";
import { type TrophyPerson } from "./wall";
import type { Frame } from "./snapshots";

// The shared resolver can fall through to workbook defaults. A reward based on
// an employee goal must have an actual effective target in Case Tracker.
export function configuredGoal(targets: PerformanceTarget[], personId: string, metricKey: string, onDate: string) {
  const applicable = targets.some((t) => t.metricKey === metricKey && t.periodGrain === "week" &&
    t.effectiveFrom <= onDate && (!t.effectiveTo || onDate < t.effectiveTo) &&
    (t.scope === "firm" || (t.scope === "role" && t.scopeRole === "paralegal") ||
      (t.scope === "user" && t.scopeUserId === personId)));
  if (!applicable) return undefined;
  const value = resolveTargetValue({ targets, userId: personId, role: "paralegal", metricKey, onDate });
  return value > 0 ? value : undefined;
}

export function scoreWeeks(input: {
  role: "paralegal" | "attorney";
  personId: string;
  currentWeek: string;
  count: number;
  historic: Map<string, HistoricWeekActuals>;
  deliverables: PerformanceDeliverable[] | null;
  targets: PerformanceTarget[] | null;
  seatedWeeks: Set<string>;
}): WeekMetricBag[] {
  const { currentWeek, personId, role, historic, targets } = input;
  const bundle = buildPersonScorecardBundle({
    role, personId, weekStart: currentWeek, lastWeekStart: shiftWeekStart(currentWeek, -1),
    targets: targets ?? [], historicActualsByWeek: historic, trendWeeks: input.count,
    deliverables: input.deliverables ?? [], commitments: [],
  });
  return [...bundle.completedWeeks, bundle.thisWeekExpected].map((card) => {
    const { weekStart } = card;
    const open = weekStart === currentWeek;
    const sheet = !open && historic.get(weekStart);
    const hasWork = card.rows.some((r) => (open ? r.done ?? 0 : r.actual) > 0);
    const known = !!sheet || (input.deliverables != null && (open || input.seatedWeeks.has(weekStart) || hasWork));
    const actual = (key: string) => {
      if (!known) return undefined;
      if (sheet && sheet[key] == null) {
        if (key !== "lit_completed_combined" ||
          !["deposition", "hearing", "mediation"].every((metric) => sheet[metric] != null)) return undefined;
      }
      const row = card.rows.find((r) => r.key === key);
      return open ? row?.done : row?.actual;
    };
    const complete = targets?.length && card.rows.every((row) => !row.countsTowardScore || actual(row.key) != null);
    return {
      weekStart, role, overall: complete ? (open ? card.doneOverall ?? null : card.overall) : null,
      demand_sent: actual("demand_sent"), lawsuit_filed: actual("lawsuit_filed"),
      discovery_responses: actual("discovery_responses"), lit_event_scheduled: actual("lit_event_scheduled"),
      lit_completed_combined: actual("lit_completed_combined"), settlement: actual("settlement"),
      disbursement: actual("disbursement"),
      targets: role === "paralegal" && targets ? {
        demand_sent: configuredGoal(targets, personId, "demand_sent", weekStart),
        lawsuit_filed: configuredGoal(targets, personId, "lawsuit_filed", weekStart),
      } : undefined,
    };
  });
}

export function eligibilityFor(rows: PerformanceStaffDates[]) {
  const byId = staffDatesByContactId(rows);
  return (id: string, week: string) => isEmployedDuringWeek({ id, active: true }, byId.get(id), week, weekEndFromStart(week));
}

// The firm rollup needs case_id to avoid counting a sheet closing again as a completed task.
export const COMPLETION_FIELDS = "id,case_id,assignee_user_id,attorney_user_id,deliverable_type,completed_at,workflow_status,client_name_snapshot,identity_key,identity_label,document_label,hearing_type";

export async function scoreData(people: TrophyPerson[], currentWeek: string, since = "0001-01-01", rechecks: Frame[] = []) {
  const db = await createPerformanceClient();
  const [pairs, done, targets, dates] = await Promise.all([
    pages((from, to) => db.from("performance_week_pairs").select("*")
      .gte("week_start", since).lte("week_start", currentWeek).order("id").range(from, to))
      .then((rows) => rows.map(rowToWeekPair)).catch(() => null),
    pages((from, to) => db.from("performance_deliverables")
      .select(COMPLETION_FIELDS)
      .eq("workflow_status", "done").gte("completed_at", since + "T00:00:00")
      .lte("completed_at", weekEndFromStart(currentWeek) + "T23:59:59.999999")
      .order("id").range(from, to)).then((rows) => rows.map(rowToDeliverable)).catch(() => null),
    listPerformanceTargets().catch(() => null),
    listPerformanceStaffDates().catch(() => null),
  ]);
  const metrics = pairs && (await Promise.all(Array.from({ length: Math.ceil(pairs.length / 50) }, (_, i) =>
    pages((from, to) => db.from("performance_week_pair_metrics").select("*")
      .in("week_pair_id", pairs.slice(i * 50, i * 50 + 50).map((p) => p.id)).order("id").range(from, to))
  )).then((batches) => batches.flat().map(rowToWeekPairMetric)).catch(() => null));
  if (!pairs || !done || !metrics || !targets || !dates) throw new Error("Case Tracker performance data is incomplete.");
  const oldest = [...rechecks.map(f => f.start), ...pairs.map((p) => p.weekStart), ...done.map((d) => d.completedAt?.slice(0, 10))]
    .reduce<string>((date, candidate) => candidate && candidate < date ? candidate : date, shiftWeekStart(currentWeek, -1));
  const firstWeek = weekStartMondayCt(new Date(oldest + "T12:00:00Z"));
  const count = listWeekStartsInclusive(firstWeek, currentWeek).length;
  const bagsByPerson = new Map<string, WeekMetricBag[]>();
  for (const person of people) {
    const personId = person.id;
    const bags: WeekMetricBag[] = [];
    for (const role of person.roles) {
      if (role !== "attorney" && role !== "paralegal") continue;
      const seats = pairs.filter((p) =>
        (role === "attorney" ? p.attorneyContactId : p.paralegalContactId) === personId);
      const historic = historicActualsByWeekForPerson({ role, personId, pairs: seats, metrics });
      const deliverables = done.filter((d) =>
        (role === "attorney" ? d.attorneyUserId : d.assigneeUserId) === personId) ?? null;
      const cards = scoreWeeks({
        personId, role, currentWeek, count, deliverables, targets, historic,
        // A previously scored week is still known when its last Done row is deleted.
        seatedWeeks: new Set([...seats.map((p) => p.weekStart),
          ...rechecks.filter(f => f.staff[personId]?.person.roles.includes(role)).map(f => f.start)]),
      });
      bags.push(...cards);
    }
    bagsByPerson.set(personId, bags);
  }
  return { bagsByPerson, targets, done, firstWeek, eligible: eligibilityFor(dates) };
}
