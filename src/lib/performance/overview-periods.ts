import { type PerformanceTarget } from "@/lib/performance/types";
import { daysInMonth } from "@/lib/performance/weeks";

export const OVERVIEW_HISTORY_START_MONTH = "2026-01";

export type MonthPeriod = { year: number; month: number; key: string };
export type QuarterPeriod = { year: number; quarter: number; key: string };

function firmTargets(
  targets: PerformanceTarget[],
  metricKey: string,
  periodGrain: PerformanceTarget["periodGrain"],
) {
  return targets.filter(
    (target) =>
      target.metricKey === metricKey && target.periodGrain === periodGrain && target.scope === "firm",
  );
}

function coversDate(target: PerformanceTarget, onDate: string) {
  if (target.effectiveFrom > onDate) return false;
  if (target.effectiveTo && target.effectiveTo <= onDate) return false;
  return true;
}

/** Goal row saved specifically for this period start, if one exists. */
export function savedFirmPeriodGoal(
  targets: PerformanceTarget[],
  metricKey: string,
  periodGrain: PerformanceTarget["periodGrain"],
  effectiveFrom: string,
) {
  return (
    firmTargets(targets, metricKey, periodGrain)
      .filter((target) => target.effectiveFrom === effectiveFrom)
      .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0] ?? null
  );
}

/** Goal that currently applies on this date, including a goal carried forward from an earlier period. */
export function coveringFirmPeriodGoal(
  targets: PerformanceTarget[],
  metricKey: string,
  periodGrain: PerformanceTarget["periodGrain"],
  onDate: string,
) {
  return (
    firmTargets(targets, metricKey, periodGrain)
      .filter((target) => coversDate(target, onDate))
      .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0] ?? null
  );
}

export function periodKeyFromStart(effectiveFrom: string, grain: "month" | "quarter") {
  if (grain === "month") return effectiveFrom.slice(0, 7);
  const year = Number(effectiveFrom.slice(0, 4));
  const month = Number(effectiveFrom.slice(5, 7));
  return quarterKey(year, Math.floor((month - 1) / 3) + 1);
}

function hasFirmTargetStarting(
  targets: PerformanceTarget[],
  metricKey: string,
  periodGrain: PerformanceTarget["periodGrain"],
  effectiveFrom: string,
) {
  return targets.some(
    (target) =>
      target.metricKey === metricKey &&
      target.periodGrain === periodGrain &&
      target.scope === "firm" &&
      target.effectiveFrom === effectiveFrom,
  );
}

export function monthKey(year: number, month1to12: number) {
  return `${year}-${String(month1to12).padStart(2, "0")}`;
}

export function quarterKey(year: number, quarter1to4: number) {
  return `${year}-Q${quarter1to4}`;
}

export function monthStartYmd(year: number, month1to12: number) {
  return `${monthKey(year, month1to12)}-01`;
}

export function monthEndYmd(year: number, month1to12: number) {
  const day = daysInMonth(year, month1to12);
  return `${monthKey(year, month1to12)}-${String(day).padStart(2, "0")}`;
}

export function quarterStartYmd(year: number, quarter1to4: number) {
  const month = (quarter1to4 - 1) * 3 + 1;
  return monthStartYmd(year, month);
}

export function parseMonthKey(value: string | undefined, fallback: MonthPeriod): MonthPeriod {
  if (!value || !/^\d{4}-\d{2}$/.test(value)) return fallback;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  if (!Number.isInteger(year) || month < 1 || month > 12) return fallback;
  return { year, month, key: monthKey(year, month) };
}

export function parseQuarterKey(value: string | undefined, fallback: QuarterPeriod): QuarterPeriod {
  const match = value?.match(/^(\d{4})-Q([1-4])$/);
  if (!match) return fallback;
  const year = Number(match[1]);
  const quarter = Number(match[2]);
  return { year, quarter, key: quarterKey(year, quarter) };
}

export function currentMonthPeriod(todayYmd: string): MonthPeriod {
  return parseMonthKey(todayYmd.slice(0, 7), { year: 2026, month: 1, key: "2026-01" });
}

export function currentQuarterPeriod(todayYmd: string): QuarterPeriod {
  const month = currentMonthPeriod(todayYmd);
  const quarter = Math.floor((month.month - 1) / 3) + 1;
  return { year: month.year, quarter, key: quarterKey(month.year, quarter) };
}

function addMonths(year: number, month: number, delta: number): MonthPeriod {
  const index = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(index / 12);
  const nextMonth = (index % 12) + 1;
  return { year: nextYear, month: nextMonth, key: monthKey(nextYear, nextMonth) };
}

/** Settings can set the current month, earlier months back to 2026, and the next 12 months. */
export function settingsMonthOptions(todayYmd: string): MonthPeriod[] {
  const current = currentMonthPeriod(todayYmd);
  const start = parseMonthKey(OVERVIEW_HISTORY_START_MONTH, current);
  const end = addMonths(current.year, current.month, 12);
  const options: MonthPeriod[] = [];
  let cursor = start;
  while (monthKey(cursor.year, cursor.month) <= monthKey(end.year, end.month)) {
    options.push({ ...cursor, key: monthKey(cursor.year, cursor.month) });
    cursor = addMonths(cursor.year, cursor.month, 1);
  }
  return options;
}

export function settingsQuarterOptions(todayYmd: string): QuarterPeriod[] {
  const current = currentQuarterPeriod(todayYmd);
  const options: QuarterPeriod[] = [];
  let year = 2026;
  let quarter = 1;
  const endIndex = current.year * 4 + (current.quarter - 1) + 4;
  while (year * 4 + (quarter - 1) <= endIndex) {
    options.push({ year, quarter, key: quarterKey(year, quarter) });
    if (quarter === 4) {
      year += 1;
      quarter = 1;
    } else {
      quarter += 1;
    }
  }
  return options;
}

export function overviewMonthOptions(todayYmd: string, targets: PerformanceTarget[]): MonthPeriod[] {
  const current = currentMonthPeriod(todayYmd);
  return settingsMonthOptions(todayYmd).filter((option) => {
    if (option.key <= current.key) return option.key >= OVERVIEW_HISTORY_START_MONTH;
    return hasFirmTargetStarting(targets, "signed_case", "month", monthStartYmd(option.year, option.month));
  });
}

export function overviewQuarterOptions(todayYmd: string, targets: PerformanceTarget[]): QuarterPeriod[] {
  const current = currentQuarterPeriod(todayYmd);
  return settingsQuarterOptions(todayYmd).filter((option) => {
    const index = option.year * 4 + option.quarter;
    const currentIndex = current.year * 4 + current.quarter;
    if (index <= currentIndex) return option.year >= 2026;
    return hasFirmTargetStarting(
      targets,
      "attorney_fees_quarter",
      "quarter",
      quarterStartYmd(option.year, option.quarter),
    );
  });
}

export function monthLabel(period: MonthPeriod) {
  return new Date(Date.UTC(period.year, period.month - 1, 1)).toLocaleString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function quarterLabel(period: QuarterPeriod) {
  return `${period.year} Q${period.quarter}`;
}

export function throughYmdForMonth(period: MonthPeriod, todayYmd: string) {
  const end = monthEndYmd(period.year, period.month);
  const start = monthStartYmd(period.year, period.month);
  if (todayYmd < start) return start;
  return todayYmd < end ? todayYmd : end;
}
