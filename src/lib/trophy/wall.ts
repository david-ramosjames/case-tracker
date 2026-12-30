import { shiftWeekStart, weekStartMondayCt } from "@/lib/performance/weeks";
import { evaluate, recordHistory, type Fact, type Sticker, type Win } from "./achievements";
import { CATALOG, definitionsFor, earnsDuringWeek, supportsPhones, type Definition, type Metric, type Period, type Role } from "./catalog";
import { type WeeklyWinnersWeek } from "./weekly-winners";

export type TrophyPerson = { id: string; name: string; roles: Role[] };
export type ClientCare = { assigned: number; contact?: number; sentiment?: number; responses?: number };
export type Week = {
  start: string;
  values: Partial<Record<Metric, number>>;
  goals?: Partial<Record<Metric, number>>;
  eligible?: boolean;
  attorney?: Partial<Record<Metric, number>>;
  /** The designated legal assistant for this reporting week, independent of attorney scores. */
  handlesDisbursements?: boolean;
  /** No assigned shifts is different from an unavailable report. */
  offDuty?: boolean;
  noClients?: boolean;
  provisional?: boolean;
  /** A current or review snapshot sourced from actuals, never forecast work. */
  confirmedActivity?: boolean;
  roles?: Role[];
};

export type CollectionInput = {
  currentWeek: string;
  weeks: Week[];
  person?: TrophyPerson;
  peers?: Map<string, Week[]>;
  comparisons?: Map<string, Fact[]>;
  people?: TrophyPerson[];
  winners?: WeeklyWinnersWeek[];
  signedMonths?: Fact[];
  quarters?: Fact[];
};

// The public record book contains only the single best result for each
// individual competition, never a roster or a colleague’s personal shelf.
export type IndividualRecord = {
  id: string; role: Role; metric: Metric; title: string; best?: Win;
};

export type TrophyWall = {
  viewerId: string;
  person: TrophyPerson;
  people: TrophyPerson[];
  currentWeek: string;
  personal: Sticker[];
  firm: Sticker[];
  individualRecords: IndividualRecord[];
  winners: WeeklyWinnersWeek[];
  care?: ClientCare;
  score?: number;
  lastWeekScore?: number;
  quarter: Fact;
  historySince: string;
  refreshedAt?: string;
  review?: {
    week: string;
    stage: "review" | "publishing" | "waiting";
    personal: Week["values"];
    firm: Week["values"];
    care?: ClientCare;
  };
};

export function reportingStart(date: string, period: Period) {
  if (period === "week") return date;
  const month = Number(date.slice(5, 7));
  const first = period === "quarter" ? 1 + Math.floor((month - 1) / 3) * 3 : month;
  return `${date.slice(0, 4)}-${String(first).padStart(2, "0")}-01`;
}

// A reporting week belongs to its Monday. A cross-month Sunday is never counted twice.
export function groupWeeks(weeks: Fact[], period: Period, perfect: boolean, currentWeek: string): Fact[] {
  const groups = new Map<string, Fact[]>();
  for (const week of weeks) {
    const key = reportingStart(week.start, period);
    const group = groups.get(key) ?? [];
    group.push(week);
    groups.set(key, group);
  }
  return Array.from(groups, ([start, group]) => {
    const open = start === reportingStart(currentWeek, period) || group.some((w) => w.open);
    const eligible = group.filter((w) => w.eligible !== false);
    const closed = eligible.filter((w) => !w.open);
    const first = weekStartMondayCt(new Date(start + "T12:00:00Z"));
    const monday = first < start ? shiftWeekStart(first, 1) : first;
    const incomplete = group[0].start !== monday || closed.some((w) => w.value == null);
    if (!eligible.length || incomplete) return { start, open };
    if (perfect) {
      let future = 0;
      if (start === reportingStart(currentWeek, period)) {
        for (let w = shiftWeekStart(currentWeek, 1); reportingStart(w, period) === start; w = shiftWeekStart(w, 1)) future++;
      }
      const value = closed.filter((w) => w.value! > 1).length;
      const note = value < closed.length ? "A completed week missed the goal." : open ? "Finalized after the period closes." : undefined;
      return { start, value, goal: eligible.length + future, open, note };
    }
    const counted = eligible.filter(w => !w.open || (w.live && w.value != null));
    const confirmed = counted.reduce((n, w) => n + w.value!, 0);
    const value = eligible.every((w) => w.value != null) ? eligible.reduce((n, w) => n + w.value!, 0) : undefined;
    return { start, open, value, confirmed, ...(counted.some(w => w.live) && { live: true }) };
  });
}

export function weeklyFacts(def: Definition, weeks: Week[], current: string): Fact[] {
  return weeks.map((week) => {
    const source = def.roles.length === 1 && def.roles[0] === "attorney" && week.attorney ? week.attorney : week.values;
    return {
      start: week.start, open: week.start === current || !!week.provisional,
      ...(week.confirmedActivity && earnsDuringWeek(def) && { live: true }),
      eligible: !!def.closingOnly !== !!week.handlesDisbursements ||
        (def.compareRole && week.roles && !canCompete(def, week, week.roles)) ||
        (def.metric === "coverage" && week.offDuty) ||
        ((def.metric === "contact" || def.metric === "sentiment") && week.noClients) ? false : week.eligible,
      value: source[def.metric],
      goal: week.goals?.[def.metric],
      note: def.metric === "coverage" && week.offDuty ? "No assigned days" : undefined,
    };
  });
}

function titleFacts(def: Definition, personId: string, winners: WeeklyWinnersWeek[]): Fact[] {
  return winners.map(({ weekStart: start, rows, spotlight }) => {
    if (def.rule === "manual") {
      const won = spotlight.holderId === personId;
      return { start, value: won ? 1 : spotlight.status === "pending" ? undefined : 0, note: won ? spotlight.note : undefined };
    }
    const row = rows.find((r) => r.key === def.titleKey);
    const won = row?.holderIds?.includes(personId);
    return { start, value: won ? row?.result : !row || row.status === "pending" ? undefined : 0,
      note: won && (row?.holderIds?.length ?? 0) > 1 ? "Shared title" : undefined };
  }).reverse();
}

function canCompete(def: Definition, week: Week, roles: Role[]) {
  if (week.handlesDisbursements) return false;
  if (def.metric === "signed") return supportsPhones(roles) || (week.values.signed ?? 0) > 0;
  if (def.metric === "calls" || def.metric === "texts") return supportsPhones(roles);
  return !!def.compareRole && roles.includes(def.compareRole);
}

function roleHighs(def: Definition, input: CollectionInput) {
  const highs = new Map<string, Fact>();
  for (const peer of input.people ?? []) {
    const weeks = (input.peers?.get(peer.id) ?? []).filter(week => canCompete(def, week, week.roles ?? peer.roles));
    for (const fact of weeklyFacts(def, weeks, input.currentWeek)) {
      if (fact.open || fact.eligible === false || fact.value == null || fact.value <= 0) continue;
      const best = highs.get(fact.start);
      if (!best || fact.value > best.value!) highs.set(fact.start, { ...fact, holder: peer.name });
      else if (best.value === fact.value) best.holder += " & " + peer.name;
    }
  }
  return Array.from(highs.values()).sort((a, b) => a.start.localeCompare(b.start));
}

// Compute each competition once per publication. The firm board and the
// comparison on a personal card must always have the same value and holder.
export function recordBook(people: TrophyPerson[], peers: Map<string, Week[]>, currentWeek: string) {
  const comparisons = new Map<string, Fact[]>();
  const individualRecords: IndividualRecord[] = [];
  for (const def of CATALOG) {
    if (def.kind !== "record" || !def.compareRole) continue;
    const facts = roleHighs(def, { currentWeek, weeks: [], people, peers });
    comparisons.set(def.id, facts);
    individualRecords.push({
      id: def.id, role: def.compareRole, metric: def.metric, title: def.title, best: recordHistory(facts)[0],
    });
  }
  return { comparisons, individualRecords };
}

export function collection(input: CollectionInput): Sticker[] {
  const signer = input.weeks.some((w) => (w.values.signed ?? 0) > 0);
  const duty = input.weeks.find(w => w.start === input.currentWeek)?.handlesDisbursements;
  const available = definitionsFor(input.person?.roles ?? ["firm"], signer, duty);
  const activeIds = new Set(available.map((d) => d.id));
  const previous = input.person && !duty ? [
    ...definitionsFor([...new Set(input.weeks.flatMap((w) => w.roles ?? []))]),
    ...(input.weeks.some(w => w.handlesDisbursements) ? definitionsFor(["legal_assistant"], false, true) : []),
  ].filter((d) => !activeIds.has(d.id)) : [];
  return [...available, ...previous].map((def) => {
    if (def.kind === "champion" || def.rule === "manual") {
      return evaluate(def, titleFacts(def, input.person!.id, input.winners ?? []));
    }
    if (def.metric === "fees") return evaluate(def, input.quarters ?? []);
    if (!input.person && def.metric === "signed") return evaluate(def, input.signedMonths ?? []);
    const weeks = weeklyFacts(def, input.weeks, input.currentWeek);
    const facts = def.period === "week" ? weeks : groupWeeks(weeks, def.period, def.rule === "perfect", input.currentWeek);
    return evaluate(def, facts, def.compareRole ? input.comparisons?.get(def.id) ?? roleHighs(def, input) : []);
  }).flatMap((item) => {
    if (activeIds.has(item.def.id)) return [item];
    // Earned awards stay in the collection after a role change. Do not advertise retired goals.
    if (!item.history.length) return [];
    return [{ ...item, active: false, progress: "Previous role", remaining: undefined, next: undefined, target: undefined }];
  });
}

export function buildTrophyWall(input: {
  viewerId: string;
  person: TrophyPerson;
  selectable: TrophyPerson[];
  people: TrophyPerson[];
  currentWeek: string;
  weeksByPerson: Map<string, Week[]>;
  firmWeeks: Week[];
  quarters: Fact[];
  signedMonths: Fact[];
  winners: WeeklyWinnersWeek[];
  care?: ClientCare;
}): TrophyWall {
  const { person, currentWeek, winners, care } = input;
  const weeks = input.weeksByPerson.get(person.id) ?? [];
  const { comparisons, individualRecords } = recordBook(input.people, input.weeksByPerson, currentWeek);
  const personal = collection({ person, currentWeek, weeks, winners, comparisons });
  const firm = collection({ currentWeek, weeks: input.firmWeeks, quarters: input.quarters, signedMonths: input.signedMonths });
  return {
    viewerId: input.viewerId, person, people: input.selectable, currentWeek, personal, firm, individualRecords, care,
    // Leadership notes belong in the recipient's drawer only.
    winners: winners.map((week) => ({ ...week, spotlight: { ...week.spotlight, note: undefined } })),
    quarter: input.quarters.at(-1)!,
    score: weeks.find((w) => w.start === currentWeek && w.eligible !== false)?.values.overall,
    lastWeekScore: weeks.find((w) => w.start === shiftWeekStart(currentWeek, -1) && w.eligible !== false)?.values.overall,
    historySince: [input.firmWeeks[0]?.start, input.quarters[0]?.start, input.signedMonths[0]?.start]
      .filter(Boolean).sort()[0] ?? currentWeek,
  };
}
