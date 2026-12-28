const CT = "America/Chicago";

/** Monday (YYYY-MM-DD) for a date in America/Chicago. */
export function weekStartMondayCt(date: Date = new Date()): string {
  const parts = chicagoDateParts(date);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day);
  const dow = new Date(asUtc).getUTCDay(); // 0 Sun .. 6 Sat
  const offset = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(asUtc);
  monday.setUTCDate(monday.getUTCDate() + offset);
  return formatYmd(monday.getUTCFullYear(), monday.getUTCMonth() + 1, monday.getUTCDate());
}

export function weekEndFromStart(weekStartYmd: string): string {
  const [y, m, d] = weekStartYmd.split("-").map(Number);
  const end = new Date(Date.UTC(y, m - 1, d + 6));
  return formatYmd(end.getUTCFullYear(), end.getUTCMonth() + 1, end.getUTCDate());
}

/** Shift a Monday YYYY-MM-DD by whole weeks. Client-safe. */
export function shiftWeekStart(weekStartYmd: string, weekDelta: number): string {
  const [y, m, d] = weekStartYmd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + weekDelta * 7));
  return formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/** e.g. "Nov 9–15, 2026" for a Monday week start. */
export function formatWeekRangeLabel(weekStartYmd: string): string {
  const end = weekEndFromStart(weekStartYmd);
  const [ys, ms, ds] = weekStartYmd.split("-").map(Number);
  const [ye, me, de] = end.split("-").map(Number);
  const startDate = new Date(Date.UTC(ys, ms - 1, ds));
  const endDate = new Date(Date.UTC(ye, me - 1, de));
  const monthStart = startDate.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  const monthEnd = endDate.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  if (ys === ye && ms === me) {
    return `${monthStart} ${ds}–${de}, ${ys}`;
  }
  if (ys === ye) {
    return `${monthStart} ${ds} – ${monthEnd} ${de}, ${ys}`;
  }
  return `${monthStart} ${ds}, ${ys} – ${monthEnd} ${de}, ${ye}`;
}

export function isDateInWeek(ymd: string, weekStart: string) {
  const end = weekEndFromStart(weekStart);
  return ymd >= weekStart && ymd <= end;
}

export function chicagoDateParts(date: Date = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: CT,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const bag: Record<string, string> = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== "literal") bag[part.type] = part.value;
  }
  return {
    year: Number(bag.year),
    month: Number(bag.month),
    day: Number(bag.day),
    hour: Number(bag.hour === "24" ? "0" : bag.hour),
    minute: Number(bag.minute),
  };
}

export function chicagoTodayYmd(date: Date = new Date()) {
  const p = chicagoDateParts(date);
  return formatYmd(p.year, p.month, p.day);
}

export function daysInMonth(year: number, month1to12: number) {
  return new Date(Date.UTC(year, month1to12, 0)).getUTCDate();
}

export function formatYmd(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * DocketFlow `case_events.created_at` is epoch milliseconds (number or digit string).
 * Convert to ISO when recognized; leave ordinary date strings alone.
 */
export function epochMsToIso(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value > 0 && value < 1e11 ? value * 1000 : value;
    if (ms < 1e11) return null;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!/^\d{11,}$/.test(trimmed)) return null;
    const n = Number(trimmed);
    if (!Number.isFinite(n) || n < 1e11) return null;
    const d = new Date(n);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return null;
}

/** YYYY-MM-DD → UTC midnight epoch ms (for DocketFlow created_at filters). */
export function ymdToUtcEpochMs(ymd: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const ms = Date.parse(`${ymd}T00:00:00.000Z`);
  return Number.isFinite(ms) ? ms : null;
}

/** Coerce Date / string / null into text safe for .slice / comparisons. */
export function asDateText(value: unknown): string {
  if (value == null) return "";
  const fromEpoch = epochMsToIso(value);
  if (fromEpoch) return fromEpoch;
  if (typeof value === "string") return value;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  return String(value);
}

/** First YYYY-MM-DD found in a date-like value, or null. */
export function asYmdPrefix(value: unknown): string | null {
  const text = asDateText(value).trim();
  if (!text) return null;
  const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1] ?? null;
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

/** `?week=YYYY-MM-DD` from Next searchParams (Monday preferred). */
export function parseWeekParam(raw: string | string[] | undefined): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  return value;
}

/**
 * Board / identify week: requested Monday when not after the current week
 * (or `weeksAhead` weeks past it, for pages that allow planning ahead).
 */
export function resolveBoardWeekStart(
  requested: string | null | undefined,
  currentWeekStart: string = weekStartMondayCt(),
  weeksAhead = 0,
) {
  const latest = weeksAhead > 0 ? shiftWeekStart(currentWeekStart, weeksAhead) : currentWeekStart;
  if (requested && requested <= latest) return requested;
  return currentWeekStart;
}

/** Monday 9:30 CT is a snapshot checkpoint, not an edit lock. */
export function isPastMondaySnapshotCheckpoint(date: Date = new Date()) {
  const p = chicagoDateParts(date);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day);
  const dow = new Date(asUtc).getUTCDay();
  if (dow !== 1) return dow === 0 ? false : true;
  return p.hour > 9 || (p.hour === 9 && p.minute >= 30);
}

/** Instant for `ymd` at hour:minute wall time in America/Chicago. */
export function chicagoWallTimeToUtcDate(ymd: string, hour: number, minute = 0): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  // Start near CST (UTC-6), then refine against Intl Chicago parts.
  let ms = Date.UTC(y, m - 1, d, hour + 6, minute, 0, 0);
  for (let i = 0; i < 6; i++) {
    const p = chicagoDateParts(new Date(ms));
    const dayDeltaMs = Date.UTC(y, m - 1, d) - Date.UTC(p.year, p.month - 1, p.day);
    const wantMin = hour * 60 + minute;
    const gotMin = p.hour * 60 + p.minute;
    const adjust = dayDeltaMs + (wantMin - gotMin) * 60_000;
    if (adjust === 0) break;
    ms += adjust;
  }
  return new Date(ms);
}

/** Normal Monday meeting cutoff. A moved meeting can override one week. */
const NORMAL_MEETING_CUTOFF_HOUR = 12;
const MEETING_CUTOFF_HOUR_BY_WEEK: Record<string, number> = {
  // Dec 28, 2026 meeting moved from noon to 3 PM CT.
  "2026-12-28": 15,
};

export function meetingCutoffHourCt(weekStartYmd: string): number {
  return MEETING_CUTOFF_HOUR_BY_WEEK[weekStartYmd] ?? NORMAL_MEETING_CUTOFF_HOUR;
}

/** Short label for the Monday meeting cutoff, e.g. "Monday noon CT" or "Monday 3 PM CT". */
export function mondayMeetingCutoffLabel(weekStartYmd: string = weekStartMondayCt()): string {
  const hour = meetingCutoffHourCt(weekStartYmd);
  if (hour === 12) return "Monday noon CT";
  const hour12 = hour % 12 || 12;
  return `Monday ${hour12} ${hour >= 12 ? "PM" : "AM"} CT`;
}

/**
 * Most recent Monday meeting cutoff in America/Chicago that is ≤ `date`.
 * Before that cutoff, returns the previous Monday's cutoff.
 */
export function lastMondayNoonCt(date: Date = new Date()): Date {
  const mondayYmd = weekStartMondayCt(date);
  const cutoff = mondayNoonCtForWeek(mondayYmd);
  if (date.getTime() >= cutoff.getTime()) return cutoff;
  return mondayNoonCtForWeek(shiftWeekStart(mondayYmd, -1));
}

/**
 * Sunday (YYYY-MM-DD) of the week that just ended while it is still Monday before the
 * meeting cutoff, or null. Confirmations made in that window still count toward the prior week.
 */
export function priorWeekEndBeforeMondayNoon(now: Date = new Date()): string | null {
  const monday = weekStartMondayCt(now);
  const cutoff = mondayNoonCtForWeek(monday);
  if (now.getTime() >= cutoff.getTime()) return null;
  const [y, m, d] = shiftWeekStart(monday, -1).split("-").map(Number);
  const sunday = new Date(Date.UTC(y, m - 1, d + 6));
  return formatYmd(sunday.getUTCFullYear(), sunday.getUTCMonth() + 1, sunday.getUTCDate());
}

/**
 * Completion timestamp to store.
 * - An explicit date (when the event happened / was scheduled) always wins — credit goes to
 *   that date no matter when someone clicks Confirm.
 * - With no date, "now" is used, except before Monday noon CT, when it is attributed to the
 *   week that just ended (Sunday 12:00 CT) so morning-of-the-meeting clicks count last week.
 */
export function resolveCompletionIso(requested: string | null | undefined, now: Date = new Date()): string {
  const explicit = requested?.trim();
  if (explicit) return explicit;
  const priorSunday = priorWeekEndBeforeMondayNoon(now);
  return priorSunday ? `${priorSunday}T18:00:00.000Z` : now.toISOString();
}

/** True when `createdAt` is at/after the last Monday noon CT cutoff. */
export function isCreatedSinceLastMondayNoon(createdAt: unknown, now: Date = new Date()): boolean {
  const text = asDateText(createdAt);
  if (!text) return false;
  const ms = Date.parse(text);
  if (!Number.isFinite(ms)) return false;
  return ms >= lastMondayNoonCt(now).getTime();
}

/** Monday meeting cutoff in America/Chicago for a board week start (YYYY-MM-DD Monday). */
export function mondayNoonCtForWeek(weekStartYmd: string): Date {
  return chicagoWallTimeToUtcDate(weekStartYmd, meetingCutoffHourCt(weekStartYmd), 0);
}

/**
 * New vs Carryover vs Late add — based strictly on when the item was created in the
 * system, relative to the viewed week's Monday-noon meeting (CT). Whether the item is
 * committed this week has nothing to do with it.
 *
 * Viewing week Mon 12/7 (meeting 12/7 12:00 CT):
 * - Carryover = created before 11/30 12:00 CT (older than the prior meeting)
 * - New       = created 11/30 12:00 CT up to 12/7 12:00 CT (identified for this meeting) and expected
 *               on/after the week start (or no expected date, e.g. system-created rows);
 *               created in that window but already past due before the week = Carryover
 * - Late add  = created at/after 12/7 12:00 CT (identified after the meeting)
 */
export type BoardOrigin = "new" | "carryover" | "late_add";

export function isNewForBoardWeek(createdAt: unknown, weekStartYmd: string): boolean {
  const text = asDateText(createdAt);
  if (!text) return false;
  const ms = Date.parse(text);
  if (!Number.isFinite(ms)) return false;
  const thisMondayNoon = mondayNoonCtForWeek(weekStartYmd).getTime();
  const priorMondayNoon = mondayNoonCtForWeek(shiftWeekStart(weekStartYmd, -1)).getTime();
  return ms >= priorMondayNoon && ms < thisMondayNoon;
}

/** Created at/after the viewed week's Monday noon (identified after that week's meeting). */
export function isLateAddForBoardWeek(createdAt: unknown, weekStartYmd: string): boolean {
  const text = asDateText(createdAt);
  if (!text) return false;
  const ms = Date.parse(text);
  if (!Number.isFinite(ms)) return false;
  return ms >= mondayNoonCtForWeek(weekStartYmd).getTime();
}
/** Sheet / goals import rows (treated as already on the prior week’s board). */
export function isGoalsImportDeliverable(notes: unknown): boolean {
  return typeof notes === "string" && notes.includes("[goals-import]");
}

/**
 * Post-meeting create with expected completion after this week → omit from this week's
 * board entirely (Committed and In progress). It first appears next week as New.
 * Done rows completed this week still show (system late completes with no expected date).
 */
export function shouldOmitLateAddFromBoardWeek(
  createdAt: unknown,
  weekStartYmd: string,
  notes?: string | null,
  expectedYmd?: string | null,
  completedAt?: string | null,
): boolean {
  if (isGoalsImportDeliverable(notes)) return false;
  if (!isLateAddForBoardWeek(createdAt, weekStartYmd)) return false;
  const expected = asYmdPrefix(expectedYmd);
  if (!expected) return false;
  const weekEnd = weekEndFromStart(weekStartYmd);
  if (expected <= weekEnd) return false;
  const completed = asYmdPrefix(completedAt);
  if (completed && completed >= weekStartYmd && completed <= weekEnd) return false;
  return true;
}

/**
 * Board Origin for a row. Goals-sheet imports are always Carryover (they were last
 * week's sheet work even if the DB create stamp landed after prior Monday noon).
 *
 * Late add (Jon): created after this Monday noon AND
 *   (1) expected completion is this week, OR
 *   (2) no expected date and completed this week (system pickup), OR
 *   (3) open with no expected date.
 * Created after the meeting with expected after this week is omitted from the board
 * (see shouldOmitLateAddFromBoardWeek) and shows as New next week.
 */
export function boardOriginForWeek(
  createdAt: unknown,
  weekStartYmd: string,
  notes?: string | null,
  /** Expected completion day (YYYY-MM-DD). Missing = system-created row with no expected date. */
  expectedYmd?: string | null,
  completedAt?: string | null,
): BoardOrigin {
  if (isGoalsImportDeliverable(notes)) return "carryover";
  if (isLateAddForBoardWeek(createdAt, weekStartYmd)) {
    const expected = asYmdPrefix(expectedYmd);
    const weekEnd = weekEndFromStart(weekStartYmd);
    if (expected && expected > weekEnd) return "new";
    if (expected && expected >= weekStartYmd && expected <= weekEnd) return "late_add";
    if (!expected) {
      const completed = asYmdPrefix(completedAt);
      if (completed && completed >= weekStartYmd && completed <= weekEnd) return "late_add";
      return "late_add";
    }
    return "late_add";
  }
  if (isNewForBoardWeek(createdAt, weekStartYmd)) {
    const expected = asYmdPrefix(expectedYmd);
    if (expected && expected < weekStartYmd) return "carryover";
    return "new";
  }
  return "carryover";
}

export function isNewBoardOrigin(
  createdAt: unknown,
  weekStartYmd: string,
  notes?: string | null,
  expectedYmd?: string | null,
  completedAt?: string | null,
): boolean {
  return boardOriginForWeek(createdAt, weekStartYmd, notes, expectedYmd, completedAt) === "new";
}

/** @deprecated Use isNewForBoardWeek — same Monday-noon New window. */
export function isCreatedSinceWeekMondayNoon(createdAt: unknown, weekStartYmd: string): boolean {
  return isNewForBoardWeek(createdAt, weekStartYmd);
}
