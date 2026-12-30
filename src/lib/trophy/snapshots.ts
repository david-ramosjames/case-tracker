import type { Fact, Sticker } from "./achievements";
import { definitionsFor, HISTORY_START, type Metric } from "./catalog";
import type { TrophyClock } from "./clock";
import { shiftWeekStart, type WeekMetricBag } from "./compute";
import { collection, recordBook, reportingStart, type ClientCare, type TrophyPerson, type TrophyWall, type Week } from "./wall";
import { buildWeeklyWinners } from "./weekly-winners";
import { pointCredits, type PointCredit } from "./point-credits";

// Only trophy inputs and stable source references. No phones, client names, case files or emails.
export type Frame = {
  start: string;
  stage: "current" | "review" | "sealed" | "final";
  capturedAt: string;
  activityKey?: string;
  serviceAt?: string;
  imported?: boolean;
  staff: Record<string, { person: TrophyPerson; week: Week; care?: ClientCare; leads?: string[] }>;
  firm: Week;
  months: Fact[];
  quarters: Fact[];
  closingReviews?: Record<string, { assignedAt: string; counts: boolean }>;
  spotlight?: { contactId: string; name: string; note?: string | null };
};

export type Correction = {
  week: string;
  owner: string;
  metric: Metric | "responses";
  value: number;
  reason: string;
};

export function allowedCorrections(frame: Frame, owner: string): Correction["metric"][] {
  const seat = Object.hasOwn(frame.staff, owner) ? frame.staff[owner] : undefined;
  // The closing assistant's only sources are the firm total and dated reviews.
  if ((owner !== "firm" && !seat) || seat?.week.handlesDisbursements) return [];
  const metrics = definitionsFor(seat?.person.roles ?? ["firm"], !!seat?.week.values.signed)
    .map((d) => d.metric).filter((m) => !["reviews", "spotlight", "fees"].includes(m));
  // Firm signings and fees use calendar totals from Case Tracker, not a sum of weekly credits.
  const keys = new Set<Correction["metric"]>(metrics);
  if (owner === "firm") keys.delete("signed");
  if (seat?.care?.assigned) { keys.add("responses"); keys.add("contact"); }
  else { keys.delete("contact"); keys.delete("sentiment"); }
  return [...keys];
}

export function correctFrame(frame: Frame, change: Correction): Frame {
  if (frame.stage !== "final" || frame.start !== change.week) throw new Error("Select a finalized week.");
  const next = structuredClone(frame);
  const seat = next.staff[change.owner];
  const week = change.owner === "firm" ? next.firm : seat?.week;
  if (!week) throw new Error("Select a participant in this week.");
  const { metric, value } = change;
  const client = metric === "contact" || metric === "sentiment" || metric === "responses";
  if (client) {
    if (!seat?.care?.assigned) throw new Error("No client assignments were captured for this person.");
    seat.care[metric] = value;
  }
  if (metric !== "responses") {
    if (metric === "coverage") week.offDuty = false;
    week.values[metric] = value;
  }
  return next;
}

// The 8 AM service check is independent of the editable scorecard and is never
// reconstructed from live Monday afternoon data, even when a job is retried.
export function advanceFrame(old: Frame | undefined, fresh: Frame, clock: TrophyClock, initial = false): Frame {
  if (old?.stage === "final") return old;
  if (old?.stage === "sealed") return clock.publish || old.start < clock.prior ? { ...old, stage: "final" } : old;
  if (fresh.start === clock.current) return fresh;
  const historical = fresh.start < clock.prior;
  const enteringReview = fresh.start === clock.prior && clock.reviewing;
  const capture = enteringReview && clock.captureService && !old?.serviceAt;
  if (!historical && !enteringReview && !clock.seal && !initial) {
    // A missed cutoff must never silently award a late edit. An administrator can recover it.
    return old ? { ...old, stage: "review" } : { ...fresh, stage: "review" };
  }
  const result: Frame = {
    ...fresh, stage: enteringReview ? "review" : !clock.publish && !historical ? "sealed" : "final",
    serviceAt: old?.serviceAt ?? (capture ? fresh.capturedAt : undefined),
    imported: initial && !enteringReview && (historical || !clock.seal),
  };
  for (const [id, row] of Object.entries(result.staff)) {
    const care = old?.serviceAt ? old.staff[id]?.care : capture ? row.care : undefined;
    row.care = care;
    if (!result.imported || old?.serviceAt) {
      row.week.values.contact = care?.contact;
      row.week.values.sentiment = care?.sentiment;
      row.week.noClients = care?.assigned === 0;
    }
  }
  return result;
}

function winnersFromSnapshot(frame: Frame) {
  const seats = Object.values(frame.staff).filter(s => !s.week.handlesDisbursements);
  const bagsByPerson = new Map<string, WeekMetricBag[]>();
  const quoFacts = [];
  for (const { person, week } of seats) {
    const { values, attorney } = week;
    const rows: WeekMetricBag[] = [{ weekStart: frame.start, ...values, overall: values.overall ?? null }];
    if (attorney) rows.push({ weekStart: frame.start, role: "attorney", ...attorney, overall: attorney.overall ?? null });
    bagsByPerson.set(person.id, rows);
    quoFacts.push({ contactId: person.id, weekStart: frame.start, callsAnswered: values.calls, textsSent: values.texts });
  }
  return buildWeeklyWinners({
    people: seats.map((s) => s.person), eligible: (id) => frame.staff[id]?.week.eligible !== false,
    bagsByPerson, quoFacts, currentWeekStart: shiftWeekStart(frame.start, 1),
    spotlightsByWeek: new Map(frame.spotlight && !frame.staff[frame.spotlight.contactId]?.week.handlesDisbursements
      ? [[frame.start, frame.spotlight]] : []),
  })[0];
}

function calendar(frames: Frame[], kind: "months" | "quarters", today: string) {
  const current = reportingStart(today, kind === "months" ? "month" : "quarter");
  const confirmed = new Map<string, number | undefined>();
  const latest = new Map<string, Fact>();
  for (const frame of frames) {
    for (const fact of frame[kind]) {
      if (fact.start < HISTORY_START) continue;
      const live = kind === "months" && frame.stage !== "final" && !frame.imported;
      if (frame.stage === "final" || live) confirmed.set(fact.start, fact.value);
      latest.set(fact.start, { ...fact, open: frame.stage !== "final" || fact.start === current,
        confirmed: confirmed.get(fact.start), ...(live && { live: true }) });
    }
  }
  return [...latest.values()].sort((a, b) => a.start.localeCompare(b.start));
}

export type PersonalProgress = Pick<TrophyWall, "personal" | "person" | "score" | "lastWeekScore" | "care"> & {
  pending?: Week["values"]; meetingCare?: ClientCare;
};
export type FirmProgress = Pick<TrophyWall, "firm" | "individualRecords" | "currentWeek" | "quarter" | "winners" | "historySince"> & {
  pending?: Week["values"]; prior: string; published: boolean;
};
export type Progress = { firm: FirmProgress; personal: Map<string, PersonalProgress> };

export function compileProgress(source: Frame[], clock: TrophyClock, firstPointsWeek?: string): Progress & { credits: PointCredit[] } {
  const credits: PointCredit[] = [];
  const frames = source.filter(f => f.start >= HISTORY_START).sort((a, b) => a.start.localeCompare(b.start));
  const current = frames.find((f) => f.start === clock.current);
  if (!current) throw new Error("Missing open week.");
  const prior = frames.find((f) => f.start === clock.prior);
  const pending = prior?.stage !== "final" ? prior : undefined;
  const winners = frames.filter((f) => f.stage === "final").reverse().map(winnersFromSnapshot);
  const roster = new Map<string, TrophyPerson>();
  for (const frame of frames) for (const row of Object.values(frame.staff)) roster.set(row.person.id, row.person);
  const people = [...roster.values()];
  const timing = (f: Frame) => ({
    provisional: f.stage !== "final",
    confirmedActivity: !f.imported && f.stage !== "final" && (f.start === clock.current || f.start === clock.prior),
  });
  const weeksByPerson = new Map<string, Week[]>();
  for (const person of people) {
    weeksByPerson.set(person.id, frames.map((frame) => {
      const seat = frame.staff[person.id];
      const week = seat?.week ?? { start: frame.start, eligible: false, values: {} };
      // Use the same confirmed or provisional total even after an audited firm correction.
      const values = week.handlesDisbursements
        ? { reviews: week.values.reviews, disbursement: frame.firm.values.disbursement } : week.values;
      return { ...week, values, roles: seat?.person.roles, ...timing(frame) };
    }));
  }
  const firmWeeks = frames.map((f) => ({ ...f.firm, ...timing(f) }));
  const quarters = calendar(frames, "quarters", clock.today);
  const signedMonths = calendar(frames, "months", clock.today);
  const { comparisons, individualRecords } = recordBook(people, weeksByPerson, clock.current);
  const personal = new Map<string, PersonalProgress>();
  const firm: FirmProgress = {
    currentWeek: clock.current, quarter: quarters.at(-1)!,
    firm: collection({ currentWeek: clock.current, weeks: firmWeeks, quarters, signedMonths }),
    winners: winners.map((w) => ({ ...w, spotlight: { ...w.spotlight, note: undefined } })),
    pending: pending?.firm.values, published: prior?.stage === "final", prior: clock.prior,
    historySince: HISTORY_START, individualRecords,
  };
  for (const person of people) {
    const row = current.staff[person.id];
    const weeks = weeksByPerson.get(person.id)!;
    const previous = weeks.find(week => week.start === clock.prior);
    const items = collection({ person, comparisons, weeks, currentWeek: clock.current, winners });
    if (firstPointsWeek) credits.push(...pointCredits(person.id, items, weeks, clock.current, firstPointsWeek));
    personal.set(person.id, {
      person, personal: items, score: row?.week.eligible === false || row?.week.handlesDisbursements ? undefined : row?.week.values.overall,
      lastWeekScore: previous?.eligible === false || row?.week.handlesDisbursements ? undefined : previous?.values.overall,
      care: row?.week.handlesDisbursements ? undefined : row?.care, pending: pending?.staff[person.id] ? previous?.values : undefined,
      meetingCare: row?.week.handlesDisbursements ? undefined : pending?.staff[person.id]?.care,
    });
  }
  return { firm, personal, credits };
}

export function eventRows(owner: string, items: Sticker[]) {
  return items.flatMap((item) => item.history.map((win) => ({
    owner_key: owner, achievement: item.def.id, period_start: win.start, result: win,
  })));
}
