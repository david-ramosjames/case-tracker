import { shiftWeekStart, weekStartMondayCt } from "@/lib/performance/weeks";
import { evaluate, type Fact, type Sticker } from "./achievements";
import { definitionsFor, type Definition, type Metric, type Period, type Role } from "./catalog";
import { type WeeklyWinnersWeek } from "./weekly-winners";

export type TrophyPerson = { id: string; name: string; roles: Role[] };
export type ClientCare = { assigned: number; contact?: number; sentiment?: number; responses?: number };
export type Week = {
  start: string;
  values: Partial<Record<Metric, number>>;
  goals?: Partial<Record<Metric, number>>;
  eligible?: boolean;
  attorney?: Partial<Record<Metric, number>>;
};

export type CollectionInput = {
  currentWeek: string;
  weeks: Week[];
  person?: TrophyPerson;
  peers?: Map<string, Week[]>;
  people?: TrophyPerson[];
  winners?: WeeklyWinnersWeek[];
  signedMonths?: Fact[];
  quarters?: Fact[];
};

export type TrophyWall = {
  viewerId: string;
  person: TrophyPerson;
  people: TrophyPerson[];
  currentWeek: string;
  personal: Sticker[];
  firm: Sticker[];
  winners: WeeklyWinnersWeek[];
  care?: ClientCare;
  score?: number;
  quarter: Fact;
  historySince: string;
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
    const open = start === reportingStart(currentWeek, period);
    const eligible = group.filter((w) => w.eligible !== false);
    const closed = eligible.filter((w) => !w.open);
    const first = weekStartMondayCt(new Date(start + "T12:00:00Z"));
    const monday = first < start ? shiftWeekStart(first, 1) : first;
    const incomplete = group[0].start !== monday || (perfect ? closed : eligible).some((w) => w.value == null);
    if (!eligible.length || incomplete) return { start, open };
    if (perfect) {
      let future = 0;
      if (open) {
        for (let w = shiftWeekStart(currentWeek, 1); reportingStart(w, period) === start; w = shiftWeekStart(w, 1)) future++;
      }
      const value = closed.filter((w) => w.value! > 1).length;
      const note = value < closed.length ? "A completed week missed the goal." : open ? "Finalized after the period closes." : undefined;
      return { start, value, goal: eligible.length + future, open, note };
    }
    return { start, open, value: eligible.reduce((n, w) => n + w.value!, 0) };
  });
}

function weeklyFacts(def: Definition, weeks: Week[], current: string): Fact[] {
  return weeks.map((week) => {
    const source = def.roles.length === 1 && def.roles[0] === "attorney" && week.attorney ? week.attorney : week.values;
    return {
      start: week.start, open: week.start === current, eligible: week.eligible,
      value: source[def.metric], goal: week.goals?.[def.metric],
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

function roleHighs(def: Definition, input: CollectionInput) {
  const highs = new Map<string, Fact>();
  for (const peer of input.people ?? []) {
    if (!def.compareRole || !peer.roles.includes(def.compareRole)) continue;
    const weeks = input.peers?.get(peer.id) ?? [];
    for (const fact of weeklyFacts(def, weeks, input.currentWeek)) {
      if (fact.open || fact.eligible === false || fact.value == null || fact.value <= 0) continue;
      const best = highs.get(fact.start);
      if (!best || fact.value > best.value!) highs.set(fact.start, { ...fact, holder: peer.name });
      else if (best.value === fact.value) best.holder += " & " + peer.name;
    }
  }
  return Array.from(highs.values()).sort((a, b) => a.start.localeCompare(b.start));
}

export function collection(input: CollectionInput): Sticker[] {
  return definitionsFor(input.person?.roles ?? ["firm"]).map((def) => {
    if (def.kind === "champion" || def.rule === "manual") {
      return evaluate(def, titleFacts(def, input.person!.id, input.winners ?? []));
    }
    if (def.metric === "fees") return evaluate(def, input.quarters ?? []);
    if (!input.person && def.metric === "signed") return evaluate(def, input.signedMonths ?? []);
    const weeks = weeklyFacts(def, input.weeks, input.currentWeek);
    const facts = def.period === "week" ? weeks : groupWeeks(weeks, def.period, def.rule === "perfect", input.currentWeek);
    return evaluate(def, facts, def.compareRole ? roleHighs(def, input) : []);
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
  const personal = collection({ person, currentWeek, weeks, winners, peers: input.weeksByPerson, people: input.people });
  const firm = collection({ currentWeek, weeks: input.firmWeeks, quarters: input.quarters, signedMonths: input.signedMonths });
  return {
    viewerId: input.viewerId, person, people: input.selectable, currentWeek, personal, firm, care,
    // Leadership notes belong in the recipient's drawer only.
    winners: winners.map((week) => ({ ...week, spotlight: { ...week.spotlight, note: undefined } })),
    quarter: input.quarters.at(-1)!,
    score: weeks.find((w) => w.start === currentWeek && w.eligible !== false)?.values.overall,
    historySince: [input.firmWeeks[0]?.start, input.quarters[0]?.start, input.signedMonths[0]?.start]
      .filter(Boolean).sort()[0] ?? currentWeek,
  };
}