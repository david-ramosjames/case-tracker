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
  badges?: string[];
};

export type WeeklyWinnersWeek = {
  weekStart: string;
  label: string;
  rows: WinnerRow[];
  spotlight: { status: "won" | "pending"; holderId?: string; holder?: string };
};

type PersonLite = { id: string; name: string; roles: string[] };

type Candidate = { id: string; name: string; value: number };

function pickWinner(candidates: Candidate[]): Candidate | null {
  let best: Candidate | null = null;
  for (const row of candidates) {
    // A zero is never a win — nobody gets crowned for 0 events or a 0% score.
    if (!(row.value > 0)) continue;
    if (!best || row.value > best.value) best = row;
  }
  return best;
}

function rowFrom(input: {
  key: string;
  metric: WinnerMetric;
  title: string;
  roles: WinnerRole[];
  winner: Candidate | null;
  dataReady: boolean;
  format: (value: number) => string;
}): WinnerRow {
  const base = { key: input.key, metric: input.metric, title: input.title, roles: input.roles };
  if (!input.dataReady) return { ...base, status: "pending" };
  if (!input.winner) return { ...base, status: "none" };
  return {
    ...base,
    status: "won",
    holderId: input.winner.id,
    holder: input.winner.name,
    value: input.format(input.winner.value),
  };
}

export function buildWeeklyWinners(input: {
  people: PersonLite[];
  bagsByPerson: Map<string, WeekMetricBag[]>;
  quoFacts: Array<{ weekStart: string; contactId: string; callsAnswered: number; textsSent: number }>;
  spotlightsByWeek: Map<string, { contactId: string; name: string }>;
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
  const nameOf = new Map(input.people.map((person) => [person.id, person.name]));

  for (const weekStart of targets) {

    const scorePeople = input.people.filter(
      (person) => person.roles.includes("paralegal") || person.roles.includes("attorney"),
    );
    const bagFor = (personId: string) =>
      (input.bagsByPerson.get(personId) ?? []).find((bag) => bag.weekStart === weekStart) ?? null;

    const scoreBags = scorePeople.map((person) => ({ person, bag: bagFor(person.id) }));
    const scoreReady = scoreBags.some((row) => row.bag != null);

    const firmScore = pickWinner(
      scoreBags
        .filter((row) => row.bag?.overall != null)
        .map((row) => ({ id: row.person.id, name: row.person.name, value: row.bag!.overall! })),
    );
    const paraScore = pickWinner(
      scoreBags
        .filter((row) => row.person.roles.includes("paralegal") && row.bag?.overall != null)
        .map((row) => ({ id: row.person.id, name: row.person.name, value: row.bag!.overall! })),
    );
    const attorneyScore = pickWinner(
      scoreBags
        .filter((row) => row.person.roles.includes("attorney") && row.bag?.overall != null)
        .map((row) => ({ id: row.person.id, name: row.person.name, value: row.bag!.overall! })),
    );
    const paraLit = pickWinner(
      scoreBags
        .filter((row) => row.person.roles.includes("paralegal") && row.bag)
        .map((row) => ({
          id: row.person.id,
          name: row.person.name,
          value: row.bag!.lit_event_scheduled,
        })),
    );

    const quoWeek = input.quoFacts.filter((row) => row.weekStart === weekStart);
    const quoReady = quoWeek.length > 0;
    const calls = pickWinner(
      quoWeek.map((row) => ({
        id: row.contactId,
        name: nameOf.get(row.contactId) ?? "Staff",
        value: row.callsAnswered,
      })),
    );
    const texts = pickWinner(
      quoWeek.map((row) => ({
        id: row.contactId,
        name: nameOf.get(row.contactId) ?? "Staff",
        value: row.textsSent,
      })),
    );

    const rows: WinnerRow[] = [];
    const firmRow = rowFrom({
      key: "score-firm",
      metric: "score",
      title: "Highest individual weekly score",
      roles: ["paralegal", "attorney"],
      winner: firmScore,
      dataReady: scoreReady,
      format: (value) => formatPct(value),
    });
    const paraRow = rowFrom({
      key: "score-paralegal",
      metric: "score",
      title: "Top paralegal",
      roles: ["paralegal"],
      winner: paraScore,
      dataReady: scoreReady,
      format: (value) => formatPct(value),
    });
    const attorneyRow = rowFrom({
      key: "score-attorney",
      metric: "score",
      title: "Top attorney",
      roles: ["attorney"],
      winner: attorneyScore,
      dataReady: scoreReady,
      format: (value) => formatPct(value),
    });

    rows.push(firmRow, paraRow, attorneyRow);

    rows.push(
      rowFrom({
        key: "lit-paralegal",
        metric: "lit",
        title: "Most litigation events scheduled by a paralegal",
        roles: ["paralegal"],
        winner: paraLit,
        dataReady: scoreReady,
        format: (value) => String(value),
      }),
      rowFrom({
        key: "calls",
        metric: "calls",
        title: "Most calls answered",
        roles: ["legal_assistant"],
        winner: calls,
        dataReady: quoReady,
        format: (value) => String(value),
      }),
      rowFrom({
        key: "texts",
        metric: "texts",
        title: "Most texts sent",
        roles: ["legal_assistant"],
        winner: texts,
        dataReady: quoReady,
        format: (value) => String(value),
      }),
    );

    const spot = input.spotlightsByWeek.get(weekStart);
    out.push({
      weekStart,
      label: weekLabel(weekStart),
      rows,
      spotlight: spot
        ? { status: "won", holderId: spot.contactId, holder: spot.name }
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
      if (row.status === "won" && row.holderId === personId) {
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
