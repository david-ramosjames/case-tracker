import { canReceiveSpotlight, supportsPhones } from "./catalog";
import { shiftWeekStart } from "@/lib/performance/weeks";
import { formatPct, weekLabel, type WeekMetricBag } from "@/lib/trophy/compute";

export type WinnerMetric = "score" | "lit" | "calls" | "texts";
export type WinnerRole = "paralegal" | "attorney" | "legal_assistant" | "intake";

export type WinnerRow = {
  key: string;
  metric: WinnerMetric;
  title: string;
  /** Roles that can win this title (drives which personal pages list it). */
  roles: WinnerRole[];
  status: "won" | "none" | "pending";
  holderId?: string;
  holder?: string;
  value?: string;
  result?: number;
  holderIds?: string[];
};

export type WeeklyWinnersWeek = {
  weekStart: string;
  label: string;
  rows: WinnerRow[];
  spotlight: { status: "won" | "pending"; holderId?: string; holder?: string; note?: string };
};

type PersonLite = { id: string; name: string; roles: string[] };

type Candidate = { id: string; name: string; value: number };

function ranked(row: Pick<WinnerRow, "key" | "title" | "roles" | "metric">, candidates: Candidate[]): WinnerRow {
  if (!candidates.length) return { ...row, status: "pending" };
  const high = Math.max(...candidates.map((c) => c.value));
  if (high <= 0) return { ...row, status: "none" };
  const tied = candidates.filter((c) => c.value === high);
  return {
    ...row, status: "won",
    holderId: tied.length === 1 ? tied[0].id : undefined,
    holderIds: tied.map((c) => c.id),
    holder: tied.map((c) => c.name).join(" & "),
    result: high,
    value: row.metric === "score" ? formatPct(high) : String(high),
  };
}

export function buildWeeklyWinners(input: {
  people: PersonLite[];
  eligible?: (personId: string, week: string) => boolean;
  bagsByPerson: Map<string, WeekMetricBag[]>;
  quoFacts: Array<{ weekStart: string; contactId: string; callsAnswered?: number; textsSent?: number }>;
  spotlightsByWeek: Map<string, { contactId: string; name: string; note?: string | null }>;
  currentWeekStart: string;
  /** Explicit weeks to build, newest first. Overrides `weeks`. */
  weekStarts?: string[];
  /** Closed weeks to build back from last week. Defaults to just last week. */
  weeks?: number;
}): WeeklyWinnersWeek[] {
  const out: WeeklyWinnersWeek[] = [];
  const targets =
    input.weekStarts ??
    Array.from({ length: input.weeks ?? 1 }, (_, i) =>
      shiftWeekStart(input.currentWeekStart, -(i + 1)),
    );
  const phoneByWeek = new Map(input.quoFacts.map((row) => [row.contactId + ":" + row.weekStart, row]));
  const cards = new Map<string, WeekMetricBag>();
  for (const [id, weeks] of input.bagsByPerson) {
    for (const row of weeks) cards.set([id, row.weekStart, row.role].join(":"), row);
  }
  for (const weekStart of targets) {
    if (weekStart >= input.currentWeekStart) continue;
    function candidates(role: WinnerRole, metric: WinnerMetric) {
      return input.people.flatMap((person) => {
        const competes = role === "legal_assistant" ? supportsPhones(person.roles) : person.roles.includes(role);
        if (!competes || input.eligible?.(person.id, weekStart) === false) return [];
        const key = person.id + ":" + weekStart;
        const fact = phoneByWeek.get(key);
        const bag = cards.get(key + ":" + role) ?? cards.get(key + ":");
        const value = metric === "calls" ? fact?.callsAnswered : metric === "texts" ? fact?.textsSent
          : metric === "score" ? bag?.overall : bag?.lit_event_scheduled;
        return value == null || !Number.isFinite(value) ? [] : [{ id: person.id, name: person.name, value }];
      });
    }
    const rows = [
      ranked({ key: "score-paralegal", title: "Top paralegal", metric: "score", roles: ["paralegal"] }, candidates("paralegal", "score")),
      ranked({ key: "score-attorney", title: "Top attorney", metric: "score", roles: ["attorney"] }, candidates("attorney", "score")),
      ranked({ key: "lit-paralegal", title: "Most litigation events scheduled by a paralegal", metric: "lit", roles: ["paralegal"] }, candidates("paralegal", "lit")),
      ranked({ key: "calls", title: "Most calls answered", metric: "calls", roles: ["legal_assistant", "intake"] }, candidates("legal_assistant", "calls")),
      ranked({ key: "texts", title: "Most texts sent", metric: "texts", roles: ["legal_assistant", "intake"] }, candidates("legal_assistant", "texts")),
    ];
    const spot = input.spotlightsByWeek.get(weekStart);
    const recipient = spot && input.people.find(person => person.id === spot.contactId);
    out.push({
      weekStart,
      label: weekLabel(weekStart),
      rows,
      spotlight: spot && recipient && canReceiveSpotlight(recipient.roles)
        ? { status: "won", holderId: spot.contactId, holder: spot.name, note: spot.note ?? undefined }
        : { status: "pending" },
    });
  }
  return out;
}

/** Winner titles a person with these roles can compete for. */
export function titlesForRoles(rows: WinnerRow[], roles: string[]) {
  return rows.filter((row) => row.roles.some((role) => roles.includes(role)));
}

export type PersonWin = {
  weekStart: string;
  label: string;
  title: string;
  value?: string;
  metric: WinnerMetric | "spotlight";
};

/** Every weekly title this person has won, newest week first. */
export function personWinHistory(weeks: WeeklyWinnersWeek[], personId: string): PersonWin[] {
  const wins: PersonWin[] = [];
  for (const week of weeks) {
    for (const row of week.rows) {
      if (row.status === "won" && row.holderIds?.includes(personId)) {
        wins.push({
          weekStart: week.weekStart,
          label: week.label,
          title: row.title,
          value: row.value,
          metric: row.metric,
        });
      }
    }
    if (week.spotlight.status === "won" && week.spotlight.holderId === personId) {
      wins.push({
        weekStart: week.weekStart,
        label: week.label,
        title: "Bud Light Spotlight",
        metric: "spotlight",
      });
    }
  }
  return wins.sort((a, b) => b.weekStart.localeCompare(a.weekStart));
}

/** Longest run of consecutive closed weeks satisfying the predicate (oldest-first scan). */
export function longestRun(
  bagsNewestFirst: WeekMetricBag[],
  predicate: (bag: WeekMetricBag) => boolean,
) {
  let best = 0;
  let run = 0;
  for (const bag of [...bagsNewestFirst].reverse()) {
    if (predicate(bag)) {
      run += 1;
      if (run > best) best = run;
    } else {
      run = 0;
    }
  }
  return best;
}
