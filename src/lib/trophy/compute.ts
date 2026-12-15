import { formatWeekRangeLabel, shiftWeekStart, weekEndFromStart } from "@/lib/performance/weeks";

export type WeekMetricBag = {
  weekStart: string;
  role?: "paralegal" | "attorney";
  targets?: { demand_sent?: number; lawsuit_filed?: number };
  overall: number | null;
  demand_sent?: number;
  lawsuit_filed?: number;
  discovery_responses?: number;
  lit_event_scheduled?: number;
  lit_completed_combined?: number;
  settlement?: number;
  disbursement?: number;
};

export function metricValue(bag: WeekMetricBag, key: keyof WeekMetricBag) {
  const value = bag[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** Closed weeks only: newest first. */
export function closedWeeksNewestFirst(bags: WeekMetricBag[], currentWeekStart: string) {
  return [...bags]
    .filter((bag) => bag.weekStart < currentWeekStart)
    .sort((a, b) => b.weekStart.localeCompare(a.weekStart));
}

export function streakFromNewest(
  bagsNewestFirst: WeekMetricBag[],
  predicate: (bag: WeekMetricBag) => boolean,
) {
  let streak = 0;
  for (const bag of bagsNewestFirst) {
    if (!predicate(bag)) break;
    streak += 1;
  }
  return streak;
}

export function weeksInMonth(bags: WeekMetricBag[], year: number, month1to12: number) {
  const prefix = `${year}-${String(month1to12).padStart(2, "0")}`;
  return bags.filter((bag) => bag.weekStart.startsWith(prefix));
}

/** Weeks whose Monday falls in the month, excluding the still-open current week. */
export function closedWeeksInMonth(
  bags: WeekMetricBag[],
  year: number,
  month1to12: number,
  currentWeekStart: string,
) {
  return weeksInMonth(bags, year, month1to12).filter((bag) => bag.weekStart < currentWeekStart);
}

export function sumMetric(bags: WeekMetricBag[], key: keyof WeekMetricBag) {
  return bags.reduce((sum, bag) => sum + metricValue(bag, key), 0);
}

export function bestWeek(
  bags: WeekMetricBag[],
  score: (bag: WeekMetricBag) => number | null | undefined,
): { weekStart: string; value: number } | null {
  let best: { weekStart: string; value: number } | null = null;
  for (const bag of bags) {
    const value = score(bag);
    if (value == null || !Number.isFinite(value)) continue;
    if (!best || value > best.value) best = { weekStart: bag.weekStart, value };
  }
  return best;
}

export function formatPct(ratio: number | null) {
  if (ratio == null || !Number.isFinite(ratio)) return "—";
  return ratio.toLocaleString("en-US", { style: "percent", maximumFractionDigits: 0 });
}

export function weekLabel(weekStart: string) {
  return formatWeekRangeLabel(weekStart);
}

export function monthBoundsFromWeekStart(weekStart: string) {
  const [y, m] = weekStart.split("-").map(Number);
  return { year: y, month: m };
}

export function listWeekStartsInclusive(fromWeekStart: string, toWeekStart: string) {
  const out: string[] = [];
  let cursor = fromWeekStart;
  while (cursor <= toWeekStart) {
    out.push(cursor);
    cursor = shiftWeekStart(cursor, 1);
  }
  return out;
}

export function ymdInRange(ymd: string, start: string, end: string) {
  return ymd >= start && ymd <= end;
}

export function monthStartEnd(year: number, month1to12: number) {
  const start = `${year}-${String(month1to12).padStart(2, "0")}-01`;
  const lastDay = new Date(Date.UTC(year, month1to12, 0)).getUTCDate();
  const end = `${year}-${String(month1to12).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  return { start, end };
}

export function quarterBounds(year: number, quarter: number) {
  const startMonth = (quarter - 1) * 3 + 1;
  const endMonth = startMonth + 2;
  const start = `${year}-${String(startMonth).padStart(2, "0")}-01`;
  const endDay = new Date(Date.UTC(year, endMonth, 0)).getUTCDate();
  const end = `${year}-${String(endMonth).padStart(2, "0")}-${String(endDay).padStart(2, "0")}`;
  return { start, end };
}

export function currentQuarter(year: number, month1to12: number) {
  return Math.floor((month1to12 - 1) / 3) + 1;
}

export { weekEndFromStart, shiftWeekStart, formatWeekRangeLabel };
