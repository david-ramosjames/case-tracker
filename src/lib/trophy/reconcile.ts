import { METRICS, type Metric } from "./catalog";
import type { Frame } from "./snapshots";
import type { TrophyPerson, Week } from "./wall";

// These keys come from trophy_source_changes. The fingerprints contain no case
// details. A moved completion changes both its former and its new owner/week.
export type SourceChanges = Record<string, { scopes: string[]; stamp: Record<string, string> }>;

export function changedFinalWeeks(frames: Frame[], changes: SourceChanges) {
  return frames.filter(f => f.stage === "final" && changes[f.start]?.scopes.length).map(f => f.start);
}

export function scoringRoster(current: TrophyPerson[], history: Frame[]) {
  const people = new Map(current.map(p => [p.id, p]));
  for (const frame of history) for (const { person } of Object.values(frame.staff)) {
    const existing = people.get(person.id);
    people.set(person.id, { ...person, roles: [...new Set([...person.roles, ...(existing?.roles ?? [])])] });
  }
  return [...people.values()];
}

const production: Metric[] = ["demand_sent", "lawsuit_filed", "discovery_responses", "lit_event_scheduled",
  "lit_completed_combined", "settlement", "disbursement"];

// Use the original roster, role, eligibility and goals. Do not rebuild Monday's
// service checks, Quo reports or manual recognition from today's assignments.
export function reconcileFrame(saved: Frame, actual: Frame, scopes: string[]): Frame {
  if (saved.stage !== "final" || saved.start !== actual.start) throw new Error("Expected the same finalized week.");
  const next = structuredClone(saved);
  const changed = new Set(scopes);
  function apply(owner: string, values: Week["values"], source: Week["values"]) {
    let updated = changed.has("score:" + owner) || changed.has("card:" + owner);
    for (const metric of production) {
      if (!changed.has(metric + ":" + owner) && !changed.has("card:" + owner)) continue;
      const value = source[metric];
      if (value == null && values[metric] == null) continue;
      // Losing the last completion is a zero. A failed source query never
      // reaches this function. Missing imported fields stay unconfirmed.
      if (value !== values[metric]) {
        values[metric] = value;
        updated = true;
      }
    }
    if (owner !== "firm" && updated) values.overall = source.overall;
  }
  apply("firm", next.firm.values, actual.firm.values);
  for (const [owner, seat] of Object.entries(next.staff)) {
    const fresh = actual.staff[owner];
    if (!fresh) throw new Error("Historical staff missing from the source comparison.");
    if (seat.week.handlesDisbursements) {
      if (changed.has("closing_reviews:firm")) {
        seat.week.values.reviews = fresh.week.values.reviews;
        next.closingReviews = actual.closingReviews;
      }
      continue;
    }
    apply(owner, seat.week.values, fresh.week.values);
    if (seat.week.attorney && fresh.week.attorney) apply(owner, seat.week.attorney, fresh.week.attorney);
    if (changed.has("signed:staff")) {
      seat.week.values.signed = fresh.week.values.signed;
      seat.leads = fresh.leads;
    }
  }
  if (changed.has("signed:firm")) {
    next.firm.values.signed = actual.firm.values.signed;
    next.months = actual.months;
  }
  if (changed.has("signed:calendar")) next.months = actual.months;
  if (changed.has("disbursement:firm") || changed.has("disbursement:calendar")) {
    next.quarters = saved.quarters.map(quarter => {
      const current = actual.quarters.find(q => q.start === quarter.start);
      return current ? { ...quarter, value: current.value } : quarter;
    });
  }
  return next;
}

// Keep the reason understandable even for a downstream award (e.g. a fifth
// week jewel lost because a demand was removed from week two).
export function correctionReasons(before: Frame[], after: Frame[]) {
  const old = new Map(before.map(f => [f.start, f]));
  const changes = new Map<string, Set<string>>();
  const record = (owner: string, week: string, a: Week["values"], b: Week["values"]) => {
    for (const key of Object.keys(METRICS) as Metric[]) {
      if (a[key] === b[key] || (a[key] == null && !b[key])) continue;
      const notes = changes.get(owner) ?? new Set<string>();
      notes.add(week + " · " + METRICS[key] + " " + (a[key] ?? "unknown") + " → " + (b[key] ?? "unknown"));
      changes.set(owner, notes);
    }
  };
  for (const frame of after) {
    const previous = old.get(frame.start);
    if (!previous) continue;
    record("firm", frame.start, previous.firm.values, frame.firm.values);
    for (const [id, seat] of Object.entries(previous.staff)) {
      const fresh = frame.staff[id]?.week;
      if (!fresh) continue;
      record(id, frame.start, seat.week.values, fresh.values);
      if (seat.week.attorney && fresh.attorney) record(id, frame.start, seat.week.attorney, fresh.attorney);
      if (fresh.handlesDisbursements) record(id, frame.start,
        { disbursement: previous.firm.values.disbursement }, { disbursement: frame.firm.values.disbursement });
    }
  }
  return Object.fromEntries(Array.from(changes, ([id, notes]) => [id, [...notes].join(" · ")]));
}
