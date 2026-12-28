import { supportsPhones } from "./catalog";
import { shiftWeekStart } from "./compute";
import type { Frame } from "./snapshots";
import { uniqueContact, type StaffContact } from "./staff";
import type { TrophyPerson } from "./wall";

// Only the final "By User" values rendered in Yesterday Call Stats.
// Quo Reporting has already resolved shared seats, filtered lines and merged availability.
export type DailyReport = {
  report_day: string;
  availability_complete: boolean;
  staff: {
    name: string;
    slackUserId?: string | null;
    answered: number;
    messages: number;
    availableMissed: number | null;
    onDuty: boolean;
  }[];
};

type PhoneStats = { calls?: number; texts?: number; coverage?: number; offDuty?: boolean };

export function completedDays(week: string, today: string) {
  // Both keys are Chicago calendar dates. Walk dates, never 24-hour time windows.
  const cursor = new Date(week + "T00:00:00Z");
  const days: string[] = [];
  for (let i = 0; i < 7; i++) {
    const day = cursor.toISOString().slice(0, 10);
    if (day >= today) break;
    days.push(day);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

// Quo can report a short label with no Slack ID for the entire week. Require
// an exact, unique directory display name backed by a unique Slack account.
// Do not infer identity from the first word of a person's full name.
function displayContact(staff: StaffContact[], label: string) {
  const id = uniqueContact(staff, "slackDisplayName", label);
  if (!id) return;
  const account = staff.find(p => p.id === id)?.slackUserId;
  if (uniqueContact(staff, "slackUserId", account) === id) return id;
}

// A shared seat's Slack link may only be present on assigned days. Reuse a
// verified, consistent link for that label within this week.
function staffLinks(staff: StaffContact[], days: (DailyReport | undefined)[]) {
  const links = new Map<string, string | null>();
  for (const day of days) {
    if (!Array.isArray(day?.staff)) continue;
    for (const row of day.staff) {
      if (!row || typeof row.name !== "string" || !row.name.trim()) continue;
      if (row.slackUserId != null && typeof row.slackUserId !== "string") continue;
      const named = uniqueContact(staff, "name", row.name) ?? displayContact(staff, row.name);
      const linked = uniqueContact(staff, "slackUserId", row.slackUserId);
      const match = linked ?? named;
      if (!match) continue;
      const previous = links.get(row.name);
      const conflict = (row.slackUserId?.trim() && !linked) || (linked && named && linked !== named) ||
        (previous !== undefined && previous !== match);
      links.set(row.name, conflict ? null : match);
    }
  }
  return links;
}

function count(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function phoneWeek(
  staff: StaffContact[], people: TrophyPerson[], reports: ReadonlyMap<string, DailyReport>,
  week: string, today: string,
) {
  const eligible = new Set(people.filter((person) => supportsPhones(person.roles)).map((p) => p.id));
  const totals = new Map<string, PhoneStats>();
  const missingDays: string[] = [];
  const missingCoverage: string[] = [];
  const invalidDays: string[] = [];
  const dates = completedDays(week, today);
  const links = staffLinks(staff, dates.map((date) => reports.get(date)));
  let hasDuty = false;
  for (const day of dates) {
    const report = reports.get(day);
    if (!report || !Array.isArray(report.staff) || report.report_day !== day) {
      missingDays.push(day);
      continue;
    }
    let coverageReady = report.availability_complete === true;
    const seen = new Set<string>();
    for (const row of report.staff) {
      const id = links.get(row?.name);
      if (!id || seen.has(id) || !count(row.answered) || !count(row.messages)) {
        if (invalidDays.at(-1) !== day) invalidDays.push(day);
        continue;
      }
      seen.add(id);
      if (!eligible.has(id)) continue;
      const stats: PhoneStats = totals.get(id) ?? {};
      stats.calls = (stats.calls ?? 0) + row.answered;
      stats.texts = (stats.texts ?? 0) + row.messages;
      if (typeof row.onDuty !== "boolean" || !count(row.availableMissed)) {
        coverageReady = false;
      } else if (row.onDuty || row.availableMissed > 0) {
        // A merged seat can lose the duty flag. Never erase misses shown in the email.
        hasDuty = true;
        stats.coverage = (stats.coverage ?? 0) + (row.availableMissed > 5 ? 1 : 0);
      }
      totals.set(id, stats);
    }
    if (!coverageReady) missingCoverage.push(day);
  }

  // A single incomplete ranking could give someone else the weekly title.
  // A missing availability column affects coverage only, never calls or messages.
  if (missingDays.length || invalidDays.length) {
    totals.clear();
  } else if (missingCoverage.length) {
    for (const stats of totals.values()) delete stats.coverage;
  } else if (hasDuty) {
    for (const id of eligible) {
      const stats = totals.get(id);
      if (stats?.coverage == null) totals.set(id, { ...stats, offDuty: true });
    }
  }
  return { rows: totals, missingDays, missingCoverage, invalidDays };
}

// A bad identity pauses the whole ranking. Repair that gap without replacing
// earlier phone results, making live queries for scores, or inferring service.
export function missingPhoneResults(frame: Frame) {
  return frame.stage === "final" && Object.values(frame.staff).every(({ week }) =>
    week.values.calls == null && week.values.texts == null && week.values.coverage == null && !week.offDuty);
}

export function recoverPhoneResults(frame: Frame, directory: StaffContact[], reports: ReadonlyMap<string, DailyReport>) {
  if (!missingPhoneResults(frame)) return;
  const intake = new Set(directory.filter(contact => contact.intakeAccess).map(contact => contact.id));
  const next = structuredClone(frame);
  const people = Object.values(next.staff).filter(({ week }) => !week.handlesDisbursements).map(({ person }) => {
    if (!supportsPhones(person.roles) && intake.has(person.id)) {
      return { ...person, roles: [...person.roles, "intake" as const] };
    }
    return person;
  });
  const phone = phoneWeek(directory, people, reports, frame.start, shiftWeekStart(frame.start, 1));
  if (phone.invalidDays.length || phone.missingDays.length || phone.missingCoverage.length) return;
  let restored = false;
  for (const person of people) {
    const stats = phone.rows.get(person.id);
    if (!stats) continue;
    const seat = next.staff[person.id];
    if (stats.calls != null && stats.texts != null) {
      // Include newly confirmed Intake members only when they were on this week's report.
      seat.person = person;
      seat.week.values.calls = stats.calls;
      seat.week.values.texts = stats.texts;
      if (stats.coverage != null) seat.week.values.coverage = stats.coverage;
      restored = true;
    }
    if (stats.offDuty && supportsPhones(seat.person.roles)) seat.week.offDuty = true;
  }
  return restored ? next : undefined;
}
