import { hasContactRole } from "@/lib/contacts/roles";
import {
  clientContactDates,
  contactNeedsFollowUp,
  contactSentimentLabel,
  type ClientContactSummary,
} from "@/lib/client-contact/types";
import { type ClientSentimentReading } from "@/lib/client-contact/repository";
import { type NeedsResponseRow } from "@/lib/needs-response/types";
import {
  buildPersonScorecardBundle,
  type HistoricWeekActuals,
} from "@/lib/performance/person-scorecard";
import { type PerformanceCommitment, type PerformanceDeliverable, type PerformanceTarget } from "@/lib/performance/types";
import { chicagoDateParts, weekStartMondayCt } from "@/lib/performance/weeks";
import { type CaseRecord, type AppUser } from "@/lib/types";
import {
  AWARD_CATALOG,
  type AwardAvailability,
  type AwardRuntimeState,
  type DemoRole,
  type TrophyCollectionWin,
} from "@/lib/trophy/catalog";
import {
  bestWeek,
  closedWeeksInMonth,
  closedWeeksNewestFirst,
  currentQuarter,
  formatPct,
  monthStartEnd,
  quarterBounds,
  streakFromNewest,
  sumMetric,
  weekEndFromStart,
  weekLabel,
  type WeekMetricBag,
  shiftWeekStart,
} from "@/lib/trophy/compute";

export type TrophyPerson = {
  id: string;
  name: string;
  roles: DemoRole[];
  primaryRole: DemoRole;
};

export type TrophyWall = {
  viewerId: string;
  person: TrophyPerson;
  people: TrophyPerson[];
  /** Prior-period unlock wins kept after the current month/week resets. */
  collectionWins: TrophyCollectionWin[];
  currentWeekStart: string;
  lastWeekStart: string;
  lastWeekLabel: string;
  states: Record<string, AwardRuntimeState>;
  guidance: string[];
};

function rolesForUser(user: AppUser): DemoRole[] {
  const roles: DemoRole[] = [];
  if (hasContactRole(user, "paralegal") || user.role === "paralegal_manager") roles.push("paralegal");
  if (hasContactRole(user, "attorney")) roles.push("attorney");
  if (hasContactRole(user, "legal_assistant")) roles.push("legal_assistant");
  return roles;
}

export function trophyPeopleFromUsers(users: AppUser[]): TrophyPerson[] {
  return users
    .filter((user) => user.active !== false)
    .map((user) => {
      const roles = rolesForUser(user);
      if (roles.length === 0) return null;
      return {
        id: user.id,
        name: user.name,
        roles,
        primaryRole: roles[0]!,
      } satisfies TrophyPerson;
    })
    .filter((person): person is TrophyPerson => Boolean(person))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function applyScorecardRows(
  row: WeekMetricBag,
  rows: Array<{ key: string; actual: number }>,
) {
  for (const metric of rows) {
    if (metric.key === "demand_sent") row.demand_sent = metric.actual;
    else if (metric.key === "lawsuit_filed") row.lawsuit_filed = metric.actual;
    else if (metric.key === "discovery_responses") row.discovery_responses = metric.actual;
    else if (metric.key === "lit_event_scheduled") row.lit_event_scheduled = metric.actual;
    else if (metric.key === "lit_completed_combined") row.lit_completed_combined = metric.actual;
    else if (metric.key === "settlement") row.settlement = metric.actual;
    else if (metric.key === "disbursement") row.disbursement = metric.actual;
  }
}

function bagsFromHistoric(
  role: "paralegal" | "attorney",
  personId: string,
  weekStarts: string[],
  historic: Map<string, HistoricWeekActuals>,
  deliverables: PerformanceDeliverable[],
  commitments: PerformanceCommitment[],
  targets: PerformanceTarget[],
  currentWeekStart: string,
  lastWeekStart: string,
): WeekMetricBag[] {
  const bundle = buildPersonScorecardBundle({
    role,
    personId,
    weekStart: currentWeekStart,
    lastWeekStart,
    deliverables,
    commitments,
    targets,
    historicActualsByWeek: historic,
    trendWeeks: Math.max(13, weekStarts.length),
  });

  const byWeek = new Map<string, WeekMetricBag>();
  for (const card of bundle.completedWeeks ?? [bundle.lastWeek]) {
    const row: WeekMetricBag = {
      weekStart: card.weekStart,
      overall: card.overall,
      demand_sent: 0,
      lawsuit_filed: 0,
      discovery_responses: 0,
      lit_event_scheduled: 0,
      lit_completed_combined: 0,
      settlement: 0,
      disbursement: 0,
    };
    applyScorecardRows(row, card.rows);
    byWeek.set(card.weekStart, row);
  }
  // Ensure last week is present even if completedWeeks was empty.
  if (!byWeek.has(bundle.lastWeek.weekStart)) {
    const card = bundle.lastWeek;
    const row: WeekMetricBag = {
      weekStart: card.weekStart,
      overall: card.overall,
      demand_sent: 0,
      lawsuit_filed: 0,
      discovery_responses: 0,
      lit_event_scheduled: 0,
      lit_completed_combined: 0,
      settlement: 0,
      disbursement: 0,
    };
    applyScorecardRows(row, card.rows);
    byWeek.set(card.weekStart, row);
  }
  return [...byWeek.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

function blockedState(availability: AwardAvailability | undefined): AwardRuntimeState | null {
  if (availability === "needs_review_feed") {
    return { earned: false, detail: "Waiting on 5-star review feed" };
  }
  if (availability === "needs_spotlight_rule") {
    return { earned: false, detail: "Needs Bud Light Spotlight rule" };
  }
  return null;
}

function setState(
  states: Record<string, AwardRuntimeState>,
  id: string,
  state: AwardRuntimeState,
) {
  states[id] = state;
}

/** Milestone trophies use "N or more" (≥ target). Copy: "9 of 10 demands · 1 to go". */
function unlockState(
  current: number,
  target: number,
  opts?: { noun?: string; period?: string; extra?: string },
): AwardRuntimeState {
  const earned = current >= target;
  const period = opts?.period ?? "this month";
  const noun = opts?.noun;
  if (earned) {
    return {
      earned: true,
      detail:
        opts?.extra ??
        (noun ? `${current} of ${target} ${noun} · earned ${period}` : `${current} of ${target} · earned ${period}`),
      current,
      target,
    };
  }
  const more = Math.max(0, target - current);
  return {
    earned: false,
    detail: noun
      ? `${current} of ${target} ${noun} · ${more} to go`
      : `${current} of ${target} · ${more} to go`,
    current,
    target,
  };
}

function monthLabel(year: number, month1to12: number) {
  return new Date(Date.UTC(year, month1to12 - 1, 1)).toLocaleString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function collectionWinsForMetric(input: {
  bags: WeekMetricBag[];
  currentWeekStart: string;
  year: number;
  month: number;
  metric: keyof WeekMetricBag;
  awardId: string;
  title: string;
  target: number;
  noun: string;
}): TrophyCollectionWin[] {
  const wins: TrophyCollectionWin[] = [];
  for (let i = 1; i <= 12; i += 1) {
    let year = input.year;
    let month = input.month - i;
    while (month <= 0) {
      month += 12;
      year -= 1;
    }
    const closed = closedWeeksInMonth(input.bags, year, month, input.currentWeekStart);
    if (!closed.length) continue;
    const total = sumMetric(closed, input.metric);
    if (total < input.target) continue;
    wins.push({
      awardId: input.awardId,
      title: input.title,
      periodLabel: monthLabel(year, month),
      value: `${total} ${input.noun}`,
    });
  }
  return wins;
}

type Hygiene = {
  over30: boolean;
  negative: boolean;
  needsResponse: boolean;
  over30Count: number;
  negativeCount: number;
  needsCount: number;
};

function hygieneForCases(input: {
  caseNumbers: string[];
  summaries: Map<string, ClientContactSummary>;
  sentiments: Map<string, ClientSentimentReading>;
  needs: NeedsResponseRow[];
}): Hygiene {
  let over30Count = 0;
  let negativeCount = 0;
  for (const caseNumber of input.caseNumbers) {
    const summary = input.summaries.get(caseNumber);
    const dates = clientContactDates(summary ?? null, { qualifying: true });
    if (contactNeedsFollowUp(dates.lastInteraction)) over30Count += 1;
    const reading = input.sentiments.get(caseNumber);
    const label = contactSentimentLabel(dates.lastInteraction, reading?.sentiment ?? null);
    if (label === "Negative") negativeCount += 1;
  }
  const needsCount = input.needs.filter((row) => input.caseNumbers.includes(row.caseNumber)).length;
  return {
    over30: over30Count > 0,
    negative: negativeCount > 0,
    needsResponse: needsCount > 0,
    over30Count,
    negativeCount,
    needsCount,
  };
}

export type TrophyWallExtras = {
  /** Bud Light assignee by week_start. */
  spotlightsByWeek: Map<string, { contactId: string; name: string }>;
  /** Five-star reviews credited to contact ids by week. */
  fiveStarByWeek: Map<string, Array<{ contactIds: string[]; caseNumber: string }>>;
  /** Quo weekly facts by contact. */
  quoFacts: Array<{
    weekStart: string;
    contactId: string;
    callsAnswered: number;
    textsSent: number;
    daysAvailableMissedOver5: number;
  }>;
  /** Intake signed cases by contact/week (intake_by). */
  intakeFacts: Array<{ weekStart: string; contactId: string; signedCases: number }>;
  /** Active hygiene streaks for the viewed person. */
  hygieneStreaks: {
    noOver30: number;
    noNegative: number;
    noNeedsResponse: number;
  };
  peopleById: Map<string, TrophyPerson>;
};

export function buildTrophyWall(input: {
  viewerId: string;
  person: TrophyPerson;
  people: TrophyPerson[];
  currentWeekStart?: string;
  /** personId → week bags for score roles */
  bagsByPerson: Map<string, WeekMetricBag[]>;
  firmByWeek: Map<string, Partial<Record<string, number>>>;
  feesByQuarter: Array<{ key: string; label: string; fees: number; goal: number }>;
  signedByMonth: Map<string, number>;
  hygiene: Hygiene;
  casesSignedLastWeek: number;
  extras?: TrophyWallExtras;
}): TrophyWall {
  const currentWeekStart = input.currentWeekStart ?? weekStartMondayCt();
  const lastWeekStart = shiftWeekStart(currentWeekStart, -1);
  const lastWeekLabel = weekLabel(lastWeekStart);
  const parts = chicagoDateParts();
  const { year, month } = { year: parts.year, month: parts.month };
  const guidance: string[] = [];
  const states: Record<string, AwardRuntimeState> = {};
  const collectionWins: TrophyCollectionWin[] = [];

  for (const award of AWARD_CATALOG) {
    const blocked = blockedState(award.availability);
    if (blocked) {
      setState(states, award.id, blocked);
    }
  }

  const personBags = input.bagsByPerson.get(input.person.id) ?? [];
  const personClosed = closedWeeksNewestFirst(personBags, currentWeekStart);
  const lastBag = personClosed.find((bag) => bag.weekStart === lastWeekStart) ?? personClosed[0] ?? null;
  const extras = input.extras;

  // —— Bud Light Spotlight (admin-assigned) ——
  const spotlight = extras?.spotlightsByWeek.get(lastWeekStart);
  setState(states, "ind-bud-light", {
    earned: Boolean(spotlight),
    detail: spotlight ? lastWeekLabel : "Not assigned for last week yet",
    holder: spotlight?.name,
    value: spotlight ? "Spotlight" : undefined,
  });

  // —— Five-star reviews (admin-logged cases) ——
  wireFiveStarAwards(states, {
    personId: input.person.id,
    roles: input.person.roles,
    fiveStarByWeek: extras?.fiveStarByWeek ?? new Map(),
    currentWeekStart,
    lastWeekStart,
    year,
    month,
  });

  // —— Individual score awards (paralegal / attorney only) ——
  if (input.person.roles.includes("paralegal") || input.person.roles.includes("attorney")) {
    const personalBest = bestWeek(personClosed, (bag) => bag.overall);
    setState(states, "ind-highest-score-personal", {
      earned: Boolean(personalBest),
      detail: personalBest ? weekLabel(personalBest.weekStart) : "No scored weeks yet",
      holder: "You",
      value: personalBest ? formatPct(personalBest.value) : undefined,
    });

    let anyoneBest: { personName: string; weekStart: string; value: number } | null = null;
    for (const person of input.people) {
      if (!person.roles.includes("paralegal") && !person.roles.includes("attorney")) continue;
      const best = bestWeek(closedWeeksNewestFirst(input.bagsByPerson.get(person.id) ?? [], currentWeekStart), (bag) => bag.overall);
      if (!best) continue;
      if (!anyoneBest || best.value > anyoneBest.value) {
        anyoneBest = { personName: person.name, weekStart: best.weekStart, value: best.value };
      }
    }
    setState(states, "ind-highest-score-anyone", {
      earned: Boolean(anyoneBest),
      detail: anyoneBest ? weekLabel(anyoneBest.weekStart) : "No scored weeks yet",
      holder: anyoneBest?.personName,
      value: anyoneBest ? formatPct(anyoneBest.value) : undefined,
    });

    const over100Streak = streakFromNewest(personClosed, (bag) => (bag.overall ?? 0) >= 1);
    setState(states, "ind-streak-over-100", {
      earned: over100Streak > 0,
      detail: over100Streak > 0 ? `${over100Streak} week${over100Streak === 1 ? "" : "s"} active` : "Not active",
    });

    const monthClosed = closedWeeksInMonth(personBags, year, month, currentWeekStart);
    const perfectMonth =
      monthClosed.length > 0 && monthClosed.every((bag) => (bag.overall ?? 0) >= 1);
    setState(states, "ind-perfect-month", {
      earned: perfectMonth,
      detail: perfectMonth
        ? "Perfect month"
        : `${monthClosed.filter((bag) => (bag.overall ?? 0) >= 1).length} of ${Math.max(monthClosed.length, 1)} weeks over 100%`,
    });

    const q = currentQuarter(year, month);
    const qBounds = quarterBounds(year, q);
    const quarterClosed = personClosed.filter(
      (bag) => bag.weekStart >= qBounds.start && bag.weekStart <= qBounds.end,
    );
    const perfectQuarter =
      quarterClosed.length > 0 && quarterClosed.every((bag) => (bag.overall ?? 0) >= 1);
    setState(states, "ind-perfect-quarter", {
      earned: perfectQuarter,
      detail: perfectQuarter
        ? `Perfect Q${q}`
        : `${quarterClosed.filter((bag) => (bag.overall ?? 0) >= 1).length} of ${Math.max(quarterClosed.length, 1)} weeks over 100%`,
    });

    let scoreChamp: { name: string; value: number } | null = null;
    for (const person of input.people) {
      if (!person.roles.includes("paralegal") && !person.roles.includes("attorney")) continue;
      const bag = (input.bagsByPerson.get(person.id) ?? []).find((row) => row.weekStart === lastWeekStart);
      if (!bag || bag.overall == null) continue;
      if (!scoreChamp || bag.overall > scoreChamp.value) {
        scoreChamp = { name: person.name, value: bag.overall };
      }
    }
    setState(states, "ind-last-week-score-champ", {
      earned: Boolean(scoreChamp),
      detail: lastWeekLabel,
      holder: scoreChamp?.name,
      value: scoreChamp ? formatPct(scoreChamp.value) : undefined,
    });
  }

  // —— Paralegal production ——
  if (input.person.roles.includes("paralegal")) {
    wireProductionRecords(states, {
      people: input.people.filter((p) => p.roles.includes("paralegal")),
      bagsByPerson: input.bagsByPerson,
      personId: input.person.id,
      currentWeekStart,
      lastWeekStart,
      lastWeekLabel,
      metric: "demand_sent",
      personalId: "para-record-demands-personal",
      anyoneId: "para-record-demands-anyone",
    });
    wireSingleRecord(states, {
      people: input.people.filter((p) => p.roles.includes("paralegal")),
      bagsByPerson: input.bagsByPerson,
      currentWeekStart,
      metric: "lawsuit_filed",
      awardId: "para-record-lawsuits",
    });
    wireSingleRecord(states, {
      people: input.people.filter((p) => p.roles.includes("paralegal")),
      bagsByPerson: input.bagsByPerson,
      currentWeekStart,
      metric: "discovery_responses",
      awardId: "para-record-discovery",
    });
    wireSingleRecord(states, {
      people: input.people.filter((p) => p.roles.includes("paralegal")),
      bagsByPerson: input.bagsByPerson,
      currentWeekStart,
      metric: "lit_event_scheduled",
      awardId: "para-record-lit-scheduled",
    });

    setState(states, "para-streak-demands", streakState(personClosed, (bag) => bag.demand_sent >= 1));
    setState(states, "para-streak-lawsuits", streakState(personClosed, (bag) => bag.lawsuit_filed >= 1));
    setState(states, "para-streak-discovery-2", streakState(personClosed, (bag) => bag.discovery_responses >= 2));
    setState(states, "para-streak-lit-3", streakState(personClosed, (bag) => bag.lit_event_scheduled >= 3));

    const monthClosed = closedWeeksInMonth(personBags, year, month, currentWeekStart);
    const demandsMonth = sumMetric(monthClosed, "demand_sent");
    const lawsuitsMonth = sumMetric(monthClosed, "lawsuit_filed");
    const litMonth = sumMetric(monthClosed, "lit_event_scheduled");
    setState(states, "para-unlock-demands-10", unlockState(demandsMonth, 10, { noun: "demands" }));
    setState(states, "para-unlock-demands-15", unlockState(demandsMonth, 15, { noun: "demands" }));
    setState(states, "para-unlock-demands-20", unlockState(demandsMonth, 20, { noun: "demands" }));
    setState(states, "para-unlock-lawsuits-10", unlockState(lawsuitsMonth, 10, { noun: "lawsuits" }));
    setState(states, "para-unlock-lit-15", unlockState(litMonth, 15, { noun: "lit events scheduled" }));
    setState(states, "para-unlock-lit-25", unlockState(litMonth, 25, { noun: "lit events scheduled" }));
    collectionWins.push(
      ...collectionWinsForMetric({
        bags: personBags,
        currentWeekStart,
        year,
        month,
        metric: "demand_sent",
        awardId: "para-unlock-demands-10",
        title: "10 or more demands in a month",
        target: 10,
        noun: "demands",
      }),
      ...collectionWinsForMetric({
        bags: personBags,
        currentWeekStart,
        year,
        month,
        metric: "demand_sent",
        awardId: "para-unlock-demands-15",
        title: "15 or more demands in a month",
        target: 15,
        noun: "demands",
      }),
      ...collectionWinsForMetric({
        bags: personBags,
        currentWeekStart,
        year,
        month,
        metric: "demand_sent",
        awardId: "para-unlock-demands-20",
        title: "20 or more demands in a month",
        target: 20,
        noun: "demands",
      }),
      ...collectionWinsForMetric({
        bags: personBags,
        currentWeekStart,
        year,
        month,
        metric: "lawsuit_filed",
        awardId: "para-unlock-lawsuits-10",
        title: "10 or more lawsuits in a month",
        target: 10,
        noun: "lawsuits",
      }),
      ...collectionWinsForMetric({
        bags: personBags,
        currentWeekStart,
        year,
        month,
        metric: "lit_event_scheduled",
        awardId: "para-unlock-lit-15",
        title: "15 or more lit events scheduled in a month",
        target: 15,
        noun: "lit events scheduled",
      }),
      ...collectionWinsForMetric({
        bags: personBags,
        currentWeekStart,
        year,
        month,
        metric: "lit_event_scheduled",
        awardId: "para-unlock-lit-25",
        title: "25 or more lit events scheduled in a month",
        target: 25,
        noun: "lit events scheduled",
      }),
    );

    wireHygiene(states, input.hygiene, {
      cleanContact: "para-clean-contact",
      cleanSentiment: "para-clean-sentiment",
      currentContact: "para-current-contact",
      currentSentiment: "para-current-sentiment",
      needsResponse: "para-needs-response",
      streakContact: "para-streak-contact",
      streakSentiment: "para-streak-sentiment",
      streaks: extras?.hygieneStreaks,
    });

    let scoreChamp: { name: string; value: number } | null = null;
    let litChamp: { name: string; value: number } | null = null;
    for (const person of input.people.filter((p) => p.roles.includes("paralegal"))) {
      const bag = (input.bagsByPerson.get(person.id) ?? []).find((row) => row.weekStart === lastWeekStart);
      if (!bag) continue;
      if (bag.overall != null && (!scoreChamp || bag.overall > scoreChamp.value)) {
        scoreChamp = { name: person.name, value: bag.overall };
      }
      if (!litChamp || bag.lit_event_scheduled > litChamp.value) {
        litChamp = { name: person.name, value: bag.lit_event_scheduled };
      }
    }
    setState(states, "para-last-week-score", {
      earned: Boolean(scoreChamp),
      detail: lastWeekLabel,
      holder: scoreChamp?.name,
      value: scoreChamp ? formatPct(scoreChamp.value) : undefined,
    });
    setState(states, "para-last-week-lit", {
      earned: Boolean(litChamp),
      detail: lastWeekLabel,
      holder: litChamp?.name,
      value: litChamp ? String(litChamp.value) : undefined,
    });
  }

  // —— Attorney ——
  if (input.person.roles.includes("attorney")) {
    wireProductionRecords(states, {
      people: input.people.filter((p) => p.roles.includes("attorney")),
      bagsByPerson: input.bagsByPerson,
      personId: input.person.id,
      currentWeekStart,
      lastWeekStart,
      lastWeekLabel,
      metric: "lit_completed_combined",
      personalId: "att-record-lit-completed-personal",
      anyoneId: "att-record-lit-completed-anyone",
    });
    wireSingleRecord(states, {
      people: input.people.filter((p) => p.roles.includes("attorney")),
      bagsByPerson: input.bagsByPerson,
      currentWeekStart,
      metric: "settlement",
      awardId: "att-record-settlements",
    });
    wireSingleRecord(states, {
      people: input.people.filter((p) => p.roles.includes("attorney")),
      bagsByPerson: input.bagsByPerson,
      currentWeekStart,
      metric: "disbursement",
      awardId: "att-record-disbursements",
    });

    setState(states, "att-streak-settlement", streakState(personClosed, (bag) => bag.settlement >= 1));
    setState(states, "att-streak-disbursement", streakState(personClosed, (bag) => bag.disbursement >= 1));
    setState(states, "att-streak-lit-completed-3", streakState(personClosed, (bag) => bag.lit_completed_combined >= 3));
    setState(states, "att-streak-lit-scheduled-4", streakState(personClosed, (bag) => bag.lit_event_scheduled >= 4));

    const monthClosed = closedWeeksInMonth(personBags, year, month, currentWeekStart);
    const settlementsMonth = sumMetric(monthClosed, "settlement");
    const disbursementsMonth = sumMetric(monthClosed, "disbursement");
    const litCompletedMonth = sumMetric(monthClosed, "lit_completed_combined");
    const litScheduledMonth = sumMetric(monthClosed, "lit_event_scheduled");
    setState(states, "att-unlock-settlements-5", unlockState(settlementsMonth, 5, { noun: "settlements" }));
    setState(states, "att-unlock-settlements-10", unlockState(settlementsMonth, 10, { noun: "settlements" }));
    setState(states, "att-unlock-disbursements-5", unlockState(disbursementsMonth, 5, { noun: "disbursements" }));
    setState(states, "att-unlock-disbursements-10", unlockState(disbursementsMonth, 10, { noun: "disbursements" }));
    setState(
      states,
      "att-unlock-lit-completed-15",
      unlockState(litCompletedMonth, 15, { noun: "lit events completed" }),
    );
    setState(
      states,
      "att-unlock-lit-completed-25",
      unlockState(litCompletedMonth, 25, { noun: "lit events completed" }),
    );
    setState(
      states,
      "att-unlock-lit-scheduled-15",
      unlockState(litScheduledMonth, 15, { noun: "lit events scheduled" }),
    );
    setState(
      states,
      "att-unlock-lit-scheduled-30",
      unlockState(litScheduledMonth, 30, { noun: "lit events scheduled" }),
    );
    collectionWins.push(
      ...collectionWinsForMetric({
        bags: personBags,
        currentWeekStart,
        year,
        month,
        metric: "settlement",
        awardId: "att-unlock-settlements-5",
        title: "5 or more settlements in a month",
        target: 5,
        noun: "settlements",
      }),
      ...collectionWinsForMetric({
        bags: personBags,
        currentWeekStart,
        year,
        month,
        metric: "settlement",
        awardId: "att-unlock-settlements-10",
        title: "10 or more settlements in a month",
        target: 10,
        noun: "settlements",
      }),
      ...collectionWinsForMetric({
        bags: personBags,
        currentWeekStart,
        year,
        month,
        metric: "disbursement",
        awardId: "att-unlock-disbursements-5",
        title: "5 or more disbursements in a month",
        target: 5,
        noun: "disbursements",
      }),
      ...collectionWinsForMetric({
        bags: personBags,
        currentWeekStart,
        year,
        month,
        metric: "disbursement",
        awardId: "att-unlock-disbursements-10",
        title: "10 or more disbursements in a month",
        target: 10,
        noun: "disbursements",
      }),
    );

    const lastLit = lastBag?.lit_completed_combined ?? 0;
    setState(
      states,
      "att-unlock-lit-completed-3",
      unlockState(lastLit, 3, {
        noun: "lit events completed",
        period: "last week",
        extra: lastLit >= 3 ? `Hit ${lastWeekLabel}` : undefined,
      }),
    );
    setState(
      states,
      "att-unlock-lit-completed-5",
      unlockState(lastLit, 5, { noun: "lit events completed", period: "last week" }),
    );

    wireHygiene(states, input.hygiene, {
      cleanContact: null,
      cleanSentiment: null,
      currentContact: "att-current-contact",
      currentSentiment: "att-current-sentiment",
      needsResponse: "att-needs-response",
      streakContact: "att-streak-contact",
      streakSentiment: "att-streak-sentiment",
      streaks: extras?.hygieneStreaks,
    });
  }

  // —— Legal assistant ——
  if (input.person.roles.includes("legal_assistant")) {
    wireHygiene(states, input.hygiene, {
      cleanContact: null,
      cleanSentiment: null,
      currentContact: "la-current-contact",
      currentSentiment: null,
      needsResponse: "la-needs-response",
      streakContact: null,
      streakSentiment: null,
      streaks: extras?.hygieneStreaks,
    });
    wireLegalAssistantQuo(states, {
      personId: input.person.id,
      people: input.people,
      quoFacts: extras?.quoFacts ?? [],
      intakeFacts: extras?.intakeFacts ?? [],
      currentWeekStart,
      lastWeekStart,
      lastWeekLabel,
      casesSignedLastWeek: input.casesSignedLastWeek,
      year,
      month,
    });
    if (!(extras?.quoFacts ?? []).length) {
      guidance.push(
        "Call / text / available-missed trophies read trophy_quo_week_facts. Quo Reporter (or a Case Tracker cron) needs to fill that table each week.",
      );
    }
  }

  // —— Intake (consultation → intake_by credit) ——
  if (input.person.roles.includes("intake") || (extras?.intakeFacts ?? []).some((row) => row.contactId === input.person.id)) {
    wireIntakeFacts(states, {
      personId: input.person.id,
      people: input.people,
      intakeFacts: extras?.intakeFacts ?? [],
      currentWeekStart,
      lastWeekStart,
      year,
      month,
    });
  }

  // —— Team ——
  wireTeam(states, {
    firmByWeek: input.firmByWeek,
    feesByQuarter: input.feesByQuarter,
    signedByMonth: input.signedByMonth,
    currentWeekStart,
    lastWeekStart,
    lastWeekLabel,
    year,
    month,
  });

  // Fill any remaining catalog rows with a neutral empty state.
  for (const award of AWARD_CATALOG) {
    if (!states[award.id]) {
      setState(states, award.id, { earned: false, detail: "Not earned yet" });
    }
  }

  // One person can be both firm score champion and paralegal score champion.
  const firmScore = states["ind-last-week-score-champ"];
  const paraScore = states["para-last-week-score"];
  if (
    firmScore?.holder &&
    paraScore?.holder &&
    firmScore.holder === paraScore.holder &&
    firmScore.value &&
    firmScore.value === paraScore.value
  ) {
    firmScore.badges = ["Firm", "Paralegal"];
    firmScore.detail = `${lastWeekLabel} · firm + paralegal champion`;
    paraScore.detail = "__duplicate__";
  }

  return {
    viewerId: input.viewerId,
    person: input.person,
    people: input.people,
    collectionWins,
    currentWeekStart,
    lastWeekStart,
    lastWeekLabel,
    states,
    guidance: [...new Set(guidance)],
  };
}

function streakState(bagsNewestFirst: WeekMetricBag[], predicate: (bag: WeekMetricBag) => boolean): AwardRuntimeState {
  const streak = streakFromNewest(bagsNewestFirst, predicate);
  return {
    earned: streak > 0,
    detail: streak > 0 ? `${streak} week${streak === 1 ? "" : "s"} active` : "Not active",
  };
}

function wireFiveStarAwards(
  states: Record<string, AwardRuntimeState>,
  input: {
    personId: string;
    roles: DemoRole[];
    fiveStarByWeek: Map<string, Array<{ contactIds: string[]; caseNumber: string }>>;
    currentWeekStart: string;
    lastWeekStart: string;
    year: number;
    month: number;
  },
) {
  const weeks = [...input.fiveStarByWeek.keys()].sort((a, b) => b.localeCompare(a));
  const personWeeks = weeks.filter((week) =>
    (input.fiveStarByWeek.get(week) ?? []).some((row) => row.contactIds.includes(input.personId)),
  );
  let streak = 0;
  for (let i = 1; ; i += 1) {
    const week = shiftWeekStart(input.currentWeekStart, -i);
    if (!(input.fiveStarByWeek.get(week) ?? []).some((row) => row.contactIds.includes(input.personId))) break;
    streak += 1;
  }
  const monthPrefix = `${input.year}-${String(input.month).padStart(2, "0")}`;
  const monthCount = personWeeks
    .filter((week) => week.startsWith(monthPrefix) && week < input.currentWeekStart)
    .reduce((sum, week) => {
      return (
        sum +
        (input.fiveStarByWeek.get(week) ?? []).filter((row) => row.contactIds.includes(input.personId)).length
      );
    }, 0);

  const firmLastWeek = (input.fiveStarByWeek.get(input.lastWeekStart) ?? []).length;

  if (input.roles.includes("paralegal")) {
    setState(states, "para-streak-5star", {
      earned: streak > 0,
      detail: streak > 0 ? `${streak} week${streak === 1 ? "" : "s"} active` : "Not active",
    });
    setState(states, "para-unlock-5star-5", unlockState(monthCount, 5, { noun: "five-star reviews" }));
    setState(states, "para-unlock-5star-10", unlockState(monthCount, 10, { noun: "five-star reviews" }));
  }
  if (input.roles.includes("attorney")) {
    setState(states, "att-streak-5star", {
      earned: streak > 0,
      detail: streak > 0 ? `${streak} week${streak === 1 ? "" : "s"} active` : "Not active",
    });
    setState(states, "att-unlock-5star-5", unlockState(monthCount, 5, { noun: "five-star reviews" }));
    setState(states, "att-unlock-5star-10", unlockState(monthCount, 10, { noun: "five-star reviews" }));
  }
  if (input.roles.includes("legal_assistant")) {
    setState(states, "la-streak-5star", {
      earned: streak > 0,
      detail: streak > 0 ? `${streak} week${streak === 1 ? "" : "s"} active` : "Not active",
    });
    setState(states, "la-unlock-5star-5", unlockState(monthCount, 5, { noun: "five-star reviews" }));
    setState(states, "la-unlock-5star-10", unlockState(monthCount, 10, { noun: "five-star reviews" }));
  }

  setState(
    states,
    "team-unlock-5star-5-week",
    unlockState(firmLastWeek, 5, { noun: "five-star reviews", period: "last week" }),
  );
  setState(
    states,
    "team-unlock-5star-10-week",
    unlockState(firmLastWeek, 10, { noun: "five-star reviews", period: "last week" }),
  );
  let teamStreak = 0;
  for (let i = 1; ; i += 1) {
    const week = shiftWeekStart(input.currentWeekStart, -i);
    if ((input.fiveStarByWeek.get(week) ?? []).length < 1) break;
    teamStreak += 1;
  }
  setState(states, "team-streak-5star", {
    earned: teamStreak > 0,
    detail: teamStreak > 0 ? `${teamStreak} week${teamStreak === 1 ? "" : "s"} active` : "Not active",
  });
}

function wireLegalAssistantQuo(
  states: Record<string, AwardRuntimeState>,
  input: {
    personId: string;
    people: TrophyPerson[];
    quoFacts: NonNullable<TrophyWallExtras["quoFacts"]>;
    intakeFacts: NonNullable<TrophyWallExtras["intakeFacts"]>;
    currentWeekStart: string;
    lastWeekStart: string;
    lastWeekLabel: string;
    casesSignedLastWeek: number;
    year: number;
    month: number;
  },
) {
  const mine = input.quoFacts.filter((row) => row.contactId === input.personId);
  const bestCallsMine = [...mine].sort((a, b) => b.callsAnswered - a.callsAnswered)[0];
  const bestTextsMine = [...mine].sort((a, b) => b.textsSent - a.textsSent)[0];
  let bestCallsAnyone: (typeof input.quoFacts)[number] | null = null;
  let bestTextsAnyone: (typeof input.quoFacts)[number] | null = null;
  for (const row of input.quoFacts) {
    if (!bestCallsAnyone || row.callsAnswered > bestCallsAnyone.callsAnswered) bestCallsAnyone = row;
    if (!bestTextsAnyone || row.textsSent > bestTextsAnyone.textsSent) bestTextsAnyone = row;
  }
  const nameOf = (id: string) => input.people.find((p) => p.id === id)?.name ?? "Staff";
  setState(states, "la-record-calls-personal", {
    earned: Boolean(bestCallsMine),
    detail: bestCallsMine ? weekLabel(bestCallsMine.weekStart) : "No Quo week facts yet",
    holder: "You",
    value: bestCallsMine ? String(bestCallsMine.callsAnswered) : undefined,
  });
  setState(states, "la-record-calls-anyone", {
    earned: Boolean(bestCallsAnyone),
    detail: bestCallsAnyone ? weekLabel(bestCallsAnyone.weekStart) : "No Quo week facts yet",
    holder: bestCallsAnyone ? nameOf(bestCallsAnyone.contactId) : undefined,
    value: bestCallsAnyone ? String(bestCallsAnyone.callsAnswered) : undefined,
  });
  const lastCalls = input.quoFacts
    .filter((row) => row.weekStart === input.lastWeekStart)
    .sort((a, b) => b.callsAnswered - a.callsAnswered)[0];
  setState(states, "la-champ-calls", {
    earned: Boolean(lastCalls),
    detail: input.lastWeekLabel,
    holder: lastCalls ? nameOf(lastCalls.contactId) : undefined,
    value: lastCalls ? String(lastCalls.callsAnswered) : undefined,
  });
  setState(states, "la-record-texts-personal", {
    earned: Boolean(bestTextsMine),
    detail: bestTextsMine ? weekLabel(bestTextsMine.weekStart) : "No Quo week facts yet",
    holder: "You",
    value: bestTextsMine ? String(bestTextsMine.textsSent) : undefined,
  });
  setState(states, "la-record-texts-anyone", {
    earned: Boolean(bestTextsAnyone),
    detail: bestTextsAnyone ? weekLabel(bestTextsAnyone.weekStart) : "No Quo week facts yet",
    holder: bestTextsAnyone ? nameOf(bestTextsAnyone.contactId) : undefined,
    value: bestTextsAnyone ? String(bestTextsAnyone.textsSent) : undefined,
  });
  const lastTexts = input.quoFacts
    .filter((row) => row.weekStart === input.lastWeekStart)
    .sort((a, b) => b.textsSent - a.textsSent)[0];
  setState(states, "la-champ-texts", {
    earned: Boolean(lastTexts),
    detail: input.lastWeekLabel,
    holder: lastTexts ? nameOf(lastTexts.contactId) : undefined,
    value: lastTexts ? String(lastTexts.textsSent) : undefined,
  });

  const lastMine = mine.find((row) => row.weekStart === input.lastWeekStart);
  setState(states, "la-clean-available", {
    earned: Boolean(lastMine && lastMine.daysAvailableMissedOver5 === 0),
    detail: lastMine
      ? lastMine.daysAvailableMissedOver5 === 0
        ? "Clean last closed week"
        : `${lastMine.daysAvailableMissedOver5} day(s) over the limit`
      : "No Quo week facts yet",
  });
  let availableStreak = 0;
  for (let i = 1; ; i += 1) {
    const week = shiftWeekStart(input.currentWeekStart, -i);
    const row = mine.find((fact) => fact.weekStart === week);
    if (!row || row.daysAvailableMissedOver5 > 0) break;
    availableStreak += 1;
  }
  setState(states, "la-streak-available", {
    earned: availableStreak > 0,
    detail: availableStreak > 0 ? `${availableStreak} week${availableStreak === 1 ? "" : "s"} active` : "Not active",
  });

  const intakeMine = input.intakeFacts.filter((row) => row.contactId === input.personId);
  const signedLast = intakeMine.find((row) => row.weekStart === input.lastWeekStart)?.signedCases ?? input.casesSignedLastWeek;
  setState(states, "la-signed-last-week", {
    earned: signedLast > 0,
    detail: input.lastWeekLabel,
    holder: "You",
    value: `${signedLast} signed`,
  });
  let signedStreak = 0;
  for (let i = 1; ; i += 1) {
    const week = shiftWeekStart(input.currentWeekStart, -i);
    const row = intakeMine.find((fact) => fact.weekStart === week);
    if (!row || row.signedCases < 1) break;
    signedStreak += 1;
  }
  setState(states, "la-streak-signed", {
    earned: signedStreak > 0,
    detail: signedStreak > 0 ? `${signedStreak} week${signedStreak === 1 ? "" : "s"} active` : "Not active",
  });
}

function wireIntakeFacts(
  states: Record<string, AwardRuntimeState>,
  input: {
    personId: string;
    people: TrophyPerson[];
    intakeFacts: NonNullable<TrophyWallExtras["intakeFacts"]>;
    currentWeekStart: string;
    lastWeekStart: string;
    year: number;
    month: number;
  },
) {
  const mine = input.intakeFacts.filter((row) => row.contactId === input.personId);
  const bestMine = [...mine].sort((a, b) => b.signedCases - a.signedCases)[0];
  const bestAnyone = [...input.intakeFacts].sort((a, b) => b.signedCases - a.signedCases)[0];
  const nameOf = (id: string) => input.people.find((p) => p.id === id)?.name ?? "Staff";
  setState(states, "int-record-signed-personal", {
    earned: Boolean(bestMine),
    detail: bestMine ? weekLabel(bestMine.weekStart) : "No intake signed facts yet",
    holder: "You",
    value: bestMine ? String(bestMine.signedCases) : undefined,
  });
  setState(states, "int-record-signed-anyone", {
    earned: Boolean(bestAnyone),
    detail: bestAnyone ? weekLabel(bestAnyone.weekStart) : "No intake signed facts yet",
    holder: bestAnyone ? nameOf(bestAnyone.contactId) : undefined,
    value: bestAnyone ? String(bestAnyone.signedCases) : undefined,
  });
  const last = mine.find((row) => row.weekStart === input.lastWeekStart)?.signedCases ?? 0;
  setState(states, "int-unlock-signed-5-week", unlockState(last, 5, { noun: "signed cases", period: "last week" }));
  setState(states, "int-unlock-signed-10-week", unlockState(last, 10, { noun: "signed cases", period: "last week" }));
  let streak = 0;
  for (let i = 1; ; i += 1) {
    const week = shiftWeekStart(input.currentWeekStart, -i);
    const row = mine.find((fact) => fact.weekStart === week);
    if (!row || row.signedCases < 5) break;
    streak += 1;
  }
  setState(states, "int-streak-signed-5", {
    earned: streak > 0,
    detail: streak > 0 ? `${streak} week${streak === 1 ? "" : "s"} active` : "Not active",
  });
  const monthPrefix = `${input.year}-${String(input.month).padStart(2, "0")}`;
  const monthCount = mine
    .filter((row) => row.weekStart.startsWith(monthPrefix) && row.weekStart < input.currentWeekStart)
    .reduce((sum, row) => sum + row.signedCases, 0);
  setState(states, "int-unlock-signed-20-month", unlockState(monthCount, 20, { noun: "signed cases" }));
  setState(states, "int-unlock-signed-30-month", unlockState(monthCount, 30, { noun: "signed cases" }));
}

function wireHygiene(
  states: Record<string, AwardRuntimeState>,
  hygiene: Hygiene,
  ids: {
    cleanContact: string | null;
    cleanSentiment: string | null;
    currentContact: string | null;
    currentSentiment: string | null;
    needsResponse: string | null;
    streakContact: string | null;
    streakSentiment: string | null;
    streaks?: { noOver30: number; noNegative: number; noNeedsResponse: number };
  },
) {
  if (ids.cleanContact) {
    setState(states, ids.cleanContact, {
      earned: !hygiene.over30,
      detail: hygiene.over30 ? `${hygiene.over30Count} over 30 days` : "Board is clean",
    });
  }
  if (ids.cleanSentiment) {
    setState(states, ids.cleanSentiment, {
      earned: !hygiene.negative,
      detail: hygiene.negative ? `${hygiene.negativeCount} negative` : "No negative clients",
    });
  }
  if (ids.currentContact) {
    setState(states, ids.currentContact, {
      earned: !hygiene.over30,
      detail: hygiene.over30 ? "Off — clients over 30 days" : "Active this week",
    });
  }
  if (ids.currentSentiment) {
    setState(states, ids.currentSentiment, {
      earned: !hygiene.negative,
      detail: hygiene.negative ? "Off — negative sentiment on board" : "Active this week",
    });
  }
  if (ids.needsResponse) {
    setState(states, ids.needsResponse, {
      earned: !hygiene.needsResponse,
      detail: hygiene.needsResponse ? `${hygiene.needsCount} needing a response` : "Queue clear",
    });
  }
  if (ids.streakContact) {
    const streak = ids.streaks?.noOver30 ?? 0;
    setState(states, ids.streakContact, {
      earned: streak > 0,
      detail: streak > 0 ? `${streak} week${streak === 1 ? "" : "s"} active` : "Not active",
    });
  }
  if (ids.streakSentiment) {
    const streak = ids.streaks?.noNegative ?? 0;
    setState(states, ids.streakSentiment, {
      earned: streak > 0,
      detail: streak > 0 ? `${streak} week${streak === 1 ? "" : "s"} active` : "Not active",
    });
  }
}

function wireProductionRecords(
  states: Record<string, AwardRuntimeState>,
  input: {
    people: TrophyPerson[];
    bagsByPerson: Map<string, WeekMetricBag[]>;
    personId: string;
    currentWeekStart: string;
    lastWeekStart: string;
    lastWeekLabel: string;
    metric: keyof WeekMetricBag;
    personalId: string;
    anyoneId: string;
  },
) {
  const personClosed = closedWeeksNewestFirst(input.bagsByPerson.get(input.personId) ?? [], input.currentWeekStart);
  const personal = bestWeek(personClosed, (bag) => Number(bag[input.metric]) || 0);
  setState(states, input.personalId, {
    earned: Boolean(personal),
    detail: personal ? weekLabel(personal.weekStart) : "No weeks yet",
    holder: "You",
    value: personal ? String(personal.value) : undefined,
  });

  let anyone: { name: string; weekStart: string; value: number } | null = null;
  for (const person of input.people) {
    const best = bestWeek(
      closedWeeksNewestFirst(input.bagsByPerson.get(person.id) ?? [], input.currentWeekStart),
      (bag) => Number(bag[input.metric]) || 0,
    );
    if (!best) continue;
    if (!anyone || best.value > anyone.value) {
      anyone = { name: person.name, weekStart: best.weekStart, value: best.value };
    }
  }
  setState(states, input.anyoneId, {
    earned: Boolean(anyone),
    detail: anyone ? weekLabel(anyone.weekStart) : "No weeks yet",
    holder: anyone?.name,
    value: anyone ? String(anyone.value) : undefined,
  });
}

function wireSingleRecord(
  states: Record<string, AwardRuntimeState>,
  input: {
    people: TrophyPerson[];
    bagsByPerson: Map<string, WeekMetricBag[]>;
    currentWeekStart: string;
    metric: keyof WeekMetricBag;
    awardId: string;
  },
) {
  let anyone: { name: string; weekStart: string; value: number } | null = null;
  for (const person of input.people) {
    const best = bestWeek(
      closedWeeksNewestFirst(input.bagsByPerson.get(person.id) ?? [], input.currentWeekStart),
      (bag) => Number(bag[input.metric]) || 0,
    );
    if (!best) continue;
    if (!anyone || best.value > anyone.value) {
      anyone = { name: person.name, weekStart: best.weekStart, value: best.value };
    }
  }
  setState(states, input.awardId, {
    earned: Boolean(anyone),
    detail: anyone ? weekLabel(anyone.weekStart) : "No weeks yet",
    holder: anyone?.name,
    value: anyone ? String(anyone.value) : undefined,
  });
}

function wireTeam(
  states: Record<string, AwardRuntimeState>,
  input: {
    firmByWeek: Map<string, Partial<Record<string, number>>>;
    feesByQuarter: Array<{ key: string; label: string; fees: number; goal: number }>;
    signedByMonth: Map<string, number>;
    currentWeekStart: string;
    lastWeekStart: string;
    lastWeekLabel: string;
    year: number;
    month: number;
  },
) {
  const firmBags: WeekMetricBag[] = [...input.firmByWeek.entries()]
    .map(([weekStart, metrics]) => ({
      weekStart,
      overall: null,
      demand_sent: Number(metrics.demand_sent) || 0,
      lawsuit_filed: Number(metrics.lawsuit_filed) || 0,
      discovery_responses: Number(metrics.discovery_responses) || 0,
      lit_event_scheduled: Number(metrics.lit_event_scheduled) || 0,
      lit_completed_combined:
        (Number(metrics.deposition) || 0) +
        (Number(metrics.mediation) || 0) +
        (Number(metrics.hearing) || 0),
      settlement: Number(metrics.settlement) || 0,
      disbursement: Number(metrics.disbursement) || 0,
    }))
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  const firmClosed = closedWeeksNewestFirst(firmBags, input.currentWeekStart);
  const monthClosed = closedWeeksInMonth(firmBags, input.year, input.month, input.currentWeekStart);
  const monthKey = `${input.year}-${String(input.month).padStart(2, "0")}`;

  const currentFees = input.feesByQuarter[0];
  setState(states, "team-fees-goal", {
    earned: Boolean(currentFees && currentFees.goal > 0 && currentFees.fees >= currentFees.goal),
    detail: currentFees
      ? currentFees.fees >= currentFees.goal
        ? `${currentFees.label} goal reached`
        : `${formatMoney(currentFees.fees)} of ${formatMoney(currentFees.goal)}`
      : "No fee goal loaded",
  });

  const bestFees = [...input.feesByQuarter].sort((a, b) => b.fees - a.fees)[0];
  setState(states, "team-record-fees-quarter", {
    earned: Boolean(bestFees),
    detail: bestFees?.label ?? "No quarters yet",
    holder: "Firm",
    value: bestFees ? formatMoney(bestFees.fees) : undefined,
  });

  let feeStreak = 0;
  for (const row of input.feesByQuarter) {
    if (row.goal > 0 && row.fees >= row.goal) feeStreak += 1;
    else break;
  }
  setState(states, "team-streak-fees", {
    earned: feeStreak > 0,
    detail: feeStreak > 0 ? `${feeStreak} quarter${feeStreak === 1 ? "" : "s"} active` : "Not active",
  });

  let bestSigned: { month: string; value: number } | null = null;
  for (const [month, value] of input.signedByMonth.entries()) {
    if (!bestSigned || value > bestSigned.value) bestSigned = { month, value };
  }
  setState(states, "team-record-signed-month", {
    earned: Boolean(bestSigned),
    detail: bestSigned?.month ?? "No months yet",
    holder: "Firm",
    value: bestSigned ? String(bestSigned.value) : undefined,
  });

  const signedThisMonth = input.signedByMonth.get(monthKey) ?? 0;
  setState(states, "team-unlock-signed-40", unlockState(signedThisMonth, 40, { noun: "signed cases" }));
  setState(states, "team-unlock-signed-50", unlockState(signedThisMonth, 50, { noun: "signed cases" }));

  const bestLit = bestWeek(firmClosed, (bag) => bag.lit_completed_combined);
  const bestSettle = bestWeek(firmClosed, (bag) => bag.settlement);
  const bestDisb = bestWeek(firmClosed, (bag) => bag.disbursement);
  setState(states, "team-record-lit-completed-week", {
    earned: Boolean(bestLit),
    detail: bestLit ? weekLabel(bestLit.weekStart) : "No weeks yet",
    holder: "Firm",
    value: bestLit ? String(bestLit.value) : undefined,
  });
  setState(states, "team-record-settlements-week", {
    earned: Boolean(bestSettle),
    detail: bestSettle ? weekLabel(bestSettle.weekStart) : "No weeks yet",
    holder: "Firm",
    value: bestSettle ? String(bestSettle.value) : undefined,
  });
  setState(states, "team-record-disbursements-week", {
    earned: Boolean(bestDisb),
    detail: bestDisb ? weekLabel(bestDisb.weekStart) : "No weeks yet",
    holder: "Firm",
    value: bestDisb ? String(bestDisb.value) : undefined,
  });

  setState(states, "team-streak-lit-12", streakState(firmClosed, (bag) => bag.lit_completed_combined > 12));
  setState(states, "team-streak-settlements-4", streakState(firmClosed, (bag) => bag.settlement >= 4));
  setState(states, "team-streak-disbursements-4", streakState(firmClosed, (bag) => bag.disbursement >= 4));

  const litMonth = sumMetric(monthClosed, "lit_completed_combined");
  const settleMonth = sumMetric(monthClosed, "settlement");
  const disbMonth = sumMetric(monthClosed, "disbursement");
  const lawsuitMonth = sumMetric(monthClosed, "lawsuit_filed");
  const demandMonth = sumMetric(monthClosed, "demand_sent");
  const discoveryMonth = sumMetric(monthClosed, "discovery_responses");
  const litSchedMonth = sumMetric(monthClosed, "lit_event_scheduled");
  setState(states, "team-unlock-lit-50", unlockState(litMonth, 50, { noun: "lit events completed" }));
  setState(states, "team-unlock-settlements-20", unlockState(settleMonth, 20, { noun: "settlements" }));
  setState(states, "team-unlock-disbursements-20", unlockState(disbMonth, 20, { noun: "disbursements" }));
  setState(states, "team-unlock-lawsuits-25", unlockState(lawsuitMonth, 25, { noun: "lawsuits" }));
  setState(states, "team-unlock-demands-25", unlockState(demandMonth, 25, { noun: "demands" }));
  setState(states, "team-unlock-discovery-50", unlockState(discoveryMonth, 50, { noun: "discovery responses" }));
  setState(states, "team-unlock-lit-scheduled-75", unlockState(litSchedMonth, 75, { noun: "lit events scheduled" }));
}

function formatMoney(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: value >= 1000 ? "compact" : "standard",
    maximumFractionDigits: 0,
  }).format(value);
}

export function bagsFromScorecardInputs(input: {
  role: "paralegal" | "attorney";
  personId: string;
  weekStarts: string[];
  historic: Map<string, HistoricWeekActuals>;
  deliverables: PerformanceDeliverable[];
  commitments: PerformanceCommitment[];
  targets: PerformanceTarget[];
  currentWeekStart: string;
  lastWeekStart: string;
}) {
  return bagsFromHistoric(
    input.role,
    input.personId,
    input.weekStarts,
    input.historic,
    input.deliverables,
    input.commitments,
    input.targets,
    input.currentWeekStart,
    input.lastWeekStart,
  );
}

export function casesForPerson(records: CaseRecord[], person: TrophyPerson) {
  return records.filter((record) => {
    if (person.roles.includes("paralegal") && record.shared.paralegalId === person.id) return true;
    if (person.roles.includes("attorney") && record.shared.attorneyId === person.id) return true;
    if (person.roles.includes("legal_assistant") && record.shared.legalAssistantId === person.id) return true;
    return false;
  });
}

export function computeHygiene(input: {
  records: CaseRecord[];
  summaries: Map<string, ClientContactSummary>;
  sentiments: Map<string, ClientSentimentReading>;
  needs: NeedsResponseRow[];
}) {
  const caseNumbers = input.records.map((record) => record.shared.caseNumber).filter(Boolean);
  return hygieneForCases({
    caseNumbers,
    summaries: input.summaries,
    sentiments: input.sentiments,
    needs: input.needs,
  });
}

export function countSignedInWeek(records: CaseRecord[], personId: string, weekStart: string) {
  const end = weekEndFromStart(weekStart);
  return records.filter((record) => {
    const signed = record.shared.dateSigned?.slice(0, 10);
    if (!signed) return false;
    if (signed < weekStart || signed > end) return false;
    return (
      record.shared.legalAssistantId === personId ||
      (!record.shared.legalAssistantId && record.shared.paralegalId === personId)
    );
  }).length;
}

export function signedCasesByMonth(records: CaseRecord[], monthsBack = 12) {
  const parts = chicagoDateParts();
  const out = new Map<string, number>();
  for (let i = 0; i < monthsBack; i += 1) {
    let year = parts.year;
    let month = parts.month - i;
    while (month <= 0) {
      month += 12;
      year -= 1;
    }
    const key = `${year}-${String(month).padStart(2, "0")}`;
    const { start, end } = monthStartEnd(year, month);
    let count = 0;
    for (const record of records) {
      const signed = record.shared.dateSigned?.slice(0, 10);
      if (signed && signed >= start && signed <= end) count += 1;
    }
    out.set(key, count);
  }
  return out;
}
