import { applyFixedUnlockTiers, applyUnlockLadder, FIXED_UNLOCK_TIERS, UNLOCK_LADDERS } from "@/lib/trophy/unlock-collections";
import { type AwardRuntimeState, type DemoRole } from "@/lib/trophy/catalog";
import { type TrophyWall } from "@/lib/trophy/wall";
import { buildWeeklyWinners } from "@/lib/trophy/weekly-winners";
import { type WeekMetricBag } from "@/lib/trophy/compute";

export type TrophyFixtureId = "paralegal" | "attorney" | "legal_assistant" | "intake" | "dual";

function bag(weekStart: string, partial: Partial<WeekMetricBag> = {}): WeekMetricBag {
  return {
    weekStart,
    overall: null,
    demand_sent: 0,
    lawsuit_filed: 0,
    discovery_responses: 0,
    lit_event_scheduled: 0,
    lit_completed_combined: 0,
    settlement: 0,
    disbursement: 0,
    ...partial,
  };
}

function ladder(key: string) {
  return UNLOCK_LADDERS.find((row) => row.collectionKey === key)!;
}

function baseWall(input: {
  id: string;
  name: string;
  roles: DemoRole[];
  states: Record<string, AwardRuntimeState>;
  wins?: TrophyWall["personWins"];
  history?: TrophyWall["collectionWins"];
}): TrophyWall {
  const people = [
    { id: "p1", name: "Pat Paralegal", roles: ["paralegal"] as DemoRole[], primaryRole: "paralegal" as const },
    { id: "a1", name: "Alex Attorney", roles: ["attorney"] as DemoRole[], primaryRole: "attorney" as const },
    { id: "l1", name: "Lee Assistant", roles: ["legal_assistant"] as DemoRole[], primaryRole: "legal_assistant" as const },
  ];
  const bagsByPerson = new Map<string, WeekMetricBag[]>([
    ["p1", [bag("2026-11-30", { overall: 1.12, lit_event_scheduled: 4, demand_sent: 3 })]],
    ["a1", [bag("2026-11-30", { overall: 0.94, settlement: 2 })]],
  ]);
  const weekly = buildWeeklyWinners({
    people,
    bagsByPerson,
    quoFacts: [{ weekStart: "2026-11-30", contactId: "l1", callsAnswered: 18, textsSent: 42 }],
    spotlightsByWeek: new Map([["2026-11-23", { contactId: "l1", name: "Lee Assistant" }]]),
    currentWeekStart: "2026-12-07",
    weeks: 1,
  });

  return {
    viewerId: input.id,
    person: {
      id: input.id,
      name: input.name,
      roles: input.roles,
      primaryRole: input.roles[0]!,
    },
    people: [
      {
        id: input.id,
        name: input.name,
        roles: input.roles,
        primaryRole: input.roles[0]!,
      },
    ],
    collectionWins: input.history ?? [],
    weeklyWinners: weekly,
    personWins: input.wins ?? [],
    currentWeekStart: "2026-12-07",
    lastWeekStart: "2026-11-30",
    lastWeekLabel: "Nov 30 – Dec 6",
    states: input.states,
    guidance: ["Development fixture — not live firm data."],
  };
}

function firmStates(states: Record<string, AwardRuntimeState>) {
  applyUnlockLadder(states, ladder("signed|month|team"), 46);
  applyUnlockLadder(states, ladder("lit-completed|month|team"), 52);
  applyUnlockLadder(states, ladder("settlements|month|team"), 18);
  applyUnlockLadder(states, ladder("disbursements|month|team"), 20);
  applyUnlockLadder(states, ladder("lawsuits|month|team"), 12);
  applyUnlockLadder(states, ladder("demands|month|team"), 22);
  applyUnlockLadder(states, ladder("discovery|month|team"), 40);
  applyUnlockLadder(states, ladder("lit-scheduled|month|team"), 60);
  applyUnlockLadder(states, ladder("five-star-reviews|week|team"), 4, "last week");
  states["team-fees-goal"] = {
    earned: false,
    detail: "Q4 2026 · $186,400 of $250,000 · 74.6%",
    current: 186400,
    target: 250000,
    value: "74.6%",
  };
  states["team-record-fees-quarter"] = {
    earned: true,
    detail: "Q2 2026",
    holder: "Firm",
    value: "$241,250",
  };
  states["team-record-signed-month"] = {
    earned: true,
    detail: "2026-09",
    holder: "Firm",
    value: "51",
  };
  states["team-record-lit-completed-week"] = {
    earned: true,
    detail: "Nov 16 – Nov 22",
    holder: "Firm",
    value: "19",
  };
  states["team-record-settlements-week"] = {
    earned: true,
    detail: "Oct 5 – Oct 11",
    holder: "Firm",
    value: "7",
  };
  states["team-record-disbursements-week"] = {
    earned: true,
    detail: "Sep 28 – Oct 4",
    holder: "Firm",
    value: "6",
  };
  states["team-streak-lit-12"] = {
    earned: true,
    detail: "3-week streak · 8 of 13 completed litigation events this week",
    value: "3",
    best: 6,
    current: 8,
    target: 13,
    unit: "week",
    goal: "Complete more than 12 litigation events each week",
    thisPeriod: "8 of 13 completed litigation events this week",
    action: "5 more to keep it going",
  };
  states["team-streak-settlements-4"] = {
    earned: true,
    detail: "3-week streak · 2 of 4 settlements this week",
    value: "3",
    best: 5,
    current: 2,
    target: 4,
    unit: "week",
    goal: "Close at least 4 settlements each week",
    thisPeriod: "2 of 4 settlements this week",
    action: "2 more to keep it going",
  };
  states["team-streak-disbursements-4"] = {
    earned: false,
    detail: "No current streak · 0 of 4 disbursements this week",
    value: "0",
    best: 2,
    current: 0,
    target: 4,
    unit: "week",
    goal: "Complete at least 4 disbursements each week",
    thisPeriod: "0 of 4 disbursements this week",
    action: "4 more to start",
  };
  states["team-streak-5star"] = {
    earned: true,
    detail: "2-week streak · 1 of 1 five-star reviews this week",
    value: "2",
    best: 4,
    current: 1,
    target: 1,
    unit: "week",
    goal: "Earn at least 1 five-star review each week",
    thisPeriod: "1 of 1 five-star reviews this week",
    action: "This week’s goal met",
  };
  states["team-streak-fees"] = {
    earned: true,
    detail: "1-quarter streak",
    value: "1",
    best: 2,
    unit: "quarter",
    goal: "Beat the attorney-fees goal each quarter",
    thisPeriod: "$186,400 of $250,000 this quarter",
    action: "Beat the fee goal to keep it going",
  };
}

export function trophyFixture(id: TrophyFixtureId): TrophyWall {
  const states: Record<string, AwardRuntimeState> = {};
  firmStates(states);

  if (id === "paralegal" || id === "dual") {
    applyUnlockLadder(states, ladder("demands|month|personal"), 12);
    applyUnlockLadder(states, ladder("lawsuits|month|personal"), 9);
    applyUnlockLadder(states, ladder("lit-scheduled|month|personal"), 15);
    applyUnlockLadder(states, ladder("five-star-reviews|month|personal"), 5);
    states["ind-highest-score-personal"] = {
      earned: true,
      detail: "Nov 16 – Nov 22",
      holder: "You",
      value: "118%",
    };
    states["ind-highest-score-anyone"] = {
      earned: true,
      detail: "Nov 16 – Nov 22",
      holder: id === "paralegal" ? "Pat Paralegal" : "Dana Dual",
      value: "118%",
    };
    states["ind-streak-over-100"] = {
      earned: true,
      detail: "2-week streak · 0 of 1 weeks over 100% this week · 1 more to keep it going",
      value: "2",
      best: 4,
      current: 0,
      target: 1,
      unit: "week",
      thisPeriod: "0 of 1 weeks over 100% this week",
      action: "1 more to keep it going",
    };
    states["ind-perfect-month"] = {
      earned: false,
      detail: "Dec 2026 · 1 of 2 weeks over 100%",
      current: 1,
      target: 2,
    };
    states["ind-perfect-quarter"] = {
      earned: false,
      detail: "Q4 2026 · 4 of 8 weeks over 100%",
      current: 4,
      target: 8,
    };
    states["para-streak-discovery-2"] = {
      earned: true,
      detail: "3-week streak · 1 of 2 discovery responses this week · 1 more to keep it going",
      value: "3",
      best: 7,
      current: 1,
      target: 2,
      unit: "week",
      thisPeriod: "1 of 2 discovery responses this week",
      action: "1 more to keep it going",
    };
    states["para-streak-demands"] = {
      earned: false,
      detail: "No current streak · 0 of 1 demands this week · 1 more to start",
      value: "0",
      best: 3,
      current: 0,
      target: 1,
      unit: "week",
      thisPeriod: "0 of 1 demands this week",
      action: "1 more to start",
    };
    states["para-streak-lawsuits"] = {
      earned: false,
      detail: "No current streak · Progress unavailable this week",
      value: "0",
      best: 0,
      unit: "week",
      thisPeriod: "Progress unavailable this week",
      action: "Progress unavailable this week",
    };
    states["para-streak-lit-3"] = {
      earned: true,
      detail: "1-week streak · 3 of 3 lit events scheduled this week · This week’s goal met",
      value: "1",
      best: 4,
      current: 3,
      target: 3,
      unit: "week",
      thisPeriod: "3 of 3 lit events scheduled this week",
      action: "This week’s goal met",
    };
    states["para-streak-5star"] = {
      earned: false,
      detail: "No current streak",
      value: "0",
      best: 1,
      unit: "week",
      thisPeriod: "Awarded at week close",
      action: "Earn 1 five-star review to start",
    };
    states["para-streak-contact"] = {
      earned: true,
      detail: "4-week streak · Clear so far this week · Stay clear through week-end",
      value: "4",
      best: 4,
      unit: "week",
      thisPeriod: "Clear so far this week",
      action: "Clear so far this week",
    };
    states["para-streak-sentiment"] = {
      earned: false,
      detail: "No current streak · Clear so far this week · Stay clear to start",
      value: "0",
      best: 2,
      unit: "week",
      thisPeriod: "Clear so far this week",
      action: "Clear so far this week",
    };
    states["para-clean-contact"] = { earned: true, detail: "Board is clean" };
    states["para-current-contact"] = { earned: true, detail: "Active this week" };
    states["para-clean-sentiment"] = { earned: false, detail: "1 negative" };
    states["para-current-sentiment"] = { earned: false, detail: "Off — negative sentiment on board" };
    states["para-needs-response"] = { earned: true, detail: "Queue clear" };
    states["para-record-demands-personal"] = {
      earned: true,
      detail: "Nov 9 – Nov 15",
      holder: "You",
      value: "6",
    };
    states["para-record-demands-anyone"] = {
      earned: true,
      detail: "Nov 9 – Nov 15",
      holder: "Pat Paralegal",
      value: "6",
    };
    states["para-record-lawsuits"] = {
      earned: true,
      detail: "Oct 12 – Oct 18",
      holder: "Pat Paralegal",
      value: "4",
    };
    states["personal:para-record-lawsuits"] = {
      earned: true,
      detail: "Oct 12 – Oct 18",
      holder: "You",
      value: "4",
    };
    states["para-record-discovery"] = {
      earned: true,
      detail: "Nov 2 – Nov 8",
      holder: "Other Paralegal",
      value: "8",
    };
    states["personal:para-record-discovery"] = {
      earned: true,
      detail: "Oct 19 – Oct 25",
      holder: "You",
      value: "5",
    };
    states["para-record-lit-scheduled"] = {
      earned: true,
      detail: "Nov 16 – Nov 22",
      holder: "Pat Paralegal",
      value: "7",
    };
    states["personal:para-record-lit-scheduled"] = {
      earned: true,
      detail: "Nov 16 – Nov 22",
      holder: "You",
      value: "7",
    };
  }

  if (id === "attorney" || id === "dual") {
    applyUnlockLadder(states, ladder("settlements|month|personal"), 6);
    applyUnlockLadder(states, ladder("disbursements|month|personal"), 4);
    applyUnlockLadder(states, ladder("lit-completed|month|personal"), 15);
    applyUnlockLadder(states, ladder("lit-scheduled|month|attorney"), 10);
    applyUnlockLadder(states, ladder("five-star-reviews|month|personal"), 5);
    applyFixedUnlockTiers(states, FIXED_UNLOCK_TIERS[0]!, 4);
    states["att-streak-settlement"] = {
      earned: true,
      detail: "2-week streak · 0 of 1 settlements this week · 1 more to keep it going",
      value: "2",
      best: 5,
      current: 0,
      target: 1,
      unit: "week",
      thisPeriod: "0 of 1 settlements this week",
      action: "1 more to keep it going",
    };
    states["att-streak-disbursement"] = {
      earned: false,
      detail: "No current streak · 1 of 1 disbursements this week · This week’s goal met",
      value: "0",
      best: 2,
      current: 1,
      target: 1,
      unit: "week",
      thisPeriod: "1 of 1 disbursements this week",
      action: "This week’s goal met",
    };
    states["att-streak-lit-completed-3"] = {
      earned: true,
      detail: "1-week streak · 2 of 3 lit events completed this week · 1 more to keep it going",
      value: "1",
      best: 3,
      current: 2,
      target: 3,
      unit: "week",
      thisPeriod: "2 of 3 lit events completed this week",
      action: "1 more to keep it going",
    };
    states["att-streak-lit-scheduled-4"] = {
      earned: false,
      detail: "No current streak · 1 of 4 lit events scheduled this week · 3 more to start",
      value: "0",
      best: 1,
      current: 1,
      target: 4,
      unit: "week",
      thisPeriod: "1 of 4 lit events scheduled this week",
      action: "3 more to start",
    };
    states["att-streak-5star"] = {
      earned: false,
      detail: "No current streak",
      value: "0",
      best: 0,
      unit: "week",
      thisPeriod: "Awarded at week close",
      action: "Earn 1 five-star review to start",
    };
    states["att-streak-contact"] = {
      earned: true,
      detail: "2-week streak · Clear so far this week",
      value: "2",
      best: 2,
      unit: "week",
      thisPeriod: "Clear so far this week",
      action: "Clear so far this week",
    };
    states["att-streak-sentiment"] = {
      earned: false,
      detail: "No current streak",
      value: "0",
      best: 0,
      unit: "week",
      thisPeriod: "Clear so far this week",
      action: "Clear so far this week",
    };
    states["att-current-contact"] = { earned: true, detail: "Active this week" };
    states["att-current-sentiment"] = { earned: true, detail: "Active this week" };
    states["att-needs-response"] = { earned: false, detail: "2 needing a response" };
    states["ind-highest-score-personal"] = states["ind-highest-score-personal"] ?? {
      earned: true,
      detail: "Nov 2 – Nov 8",
      holder: "You",
      value: "104%",
    };
    states["ind-streak-over-100"] = states["ind-streak-over-100"] ?? {
      earned: true,
      detail: "1-week streak",
      value: "1",
      best: 3,
      current: 0,
      target: 1,
      unit: "week",
      thisPeriod: "0 of 1 weeks over 100% this week",
      action: "1 more to keep it going",
    };
    states["ind-perfect-month"] = states["ind-perfect-month"] ?? {
      earned: false,
      detail: "Dec 2026 · 0 of 1 weeks over 100%",
    };
    states["ind-perfect-quarter"] = states["ind-perfect-quarter"] ?? {
      earned: false,
      detail: "Q4 2026 · 3 of 8 weeks over 100%",
    };
    states["att-record-lit-completed-personal"] = {
      earned: true,
      detail: "Nov 9 – Nov 15",
      holder: "You",
      value: "6",
    };
    states["att-record-lit-completed-anyone"] = {
      earned: true,
      detail: "Nov 9 – Nov 15",
      holder: "Alex Attorney",
      value: "6",
    };
    states["att-record-settlements"] = {
      earned: true,
      detail: "Oct 26 – Nov 1",
      holder: "Alex Attorney",
      value: "3",
    };
    states["personal:att-record-settlements"] = {
      earned: true,
      detail: "Oct 26 – Nov 1",
      holder: "You",
      value: "3",
    };
    states["att-record-disbursements"] = {
      earned: true,
      detail: "Sep 21 – Sep 27",
      holder: "Other Attorney",
      value: "4",
    };
    states["personal:att-record-disbursements"] = {
      earned: true,
      detail: "Oct 5 – Oct 11",
      holder: "You",
      value: "2",
    };
  }

  if (id === "legal_assistant") {
    applyUnlockLadder(states, ladder("five-star-reviews|month|personal"), 4);
    states["la-signed-last-week"] = {
      earned: false,
      detail: "Nov 30 – Dec 6 · not earned yet",
      holder: "You",
      value: "0 signed",
      current: 0,
      target: 1,
    };
    states["la-streak-available"] = {
      earned: true,
      detail: "8-week streak",
      value: "8",
      best: 8,
      unit: "week",
      thisPeriod: "Awarded at week close",
      action: "Clear so far this week",
    };
    states["la-streak-signed"] = {
      earned: false,
      detail: "No current streak · 0 of 1 signed cases this week · 1 more to start",
      value: "0",
      best: 2,
      current: 0,
      target: 1,
      unit: "week",
      thisPeriod: "0 of 1 signed cases this week",
      action: "1 more to start",
    };
    states["la-streak-5star"] = {
      earned: false,
      detail: "No current streak",
      value: "0",
      best: 0,
      unit: "week",
      thisPeriod: "Awarded at week close",
      action: "Earn 1 five-star review to start",
    };
    states["la-current-contact"] = { earned: true, detail: "Active this week" };
    states["la-needs-response"] = { earned: true, detail: "Queue clear" };
    states["la-clean-available"] = { earned: true, detail: "Clean last closed week" };
    states["la-record-calls-personal"] = {
      earned: true,
      detail: "Nov 16 – Nov 22",
      holder: "You",
      value: "22",
    };
    states["la-record-calls-anyone"] = {
      earned: true,
      detail: "Nov 16 – Nov 22",
      holder: "Lee Assistant",
      value: "22",
    };
    states["la-record-texts-personal"] = {
      earned: true,
      detail: "Nov 30 – Dec 6",
      holder: "You",
      value: "42",
    };
    states["la-record-texts-anyone"] = {
      earned: true,
      detail: "Nov 30 – Dec 6",
      holder: "Lee Assistant",
      value: "42",
    };
  }

  if (id === "intake") {
    applyUnlockLadder(states, ladder("signed|week|intake"), 6, "last week");
    applyUnlockLadder(states, ladder("signed|month|intake"), 24);
    states["int-streak-signed-5"] = {
      earned: true,
      detail: "2-week streak · 3 of 5 signed cases this week · 2 more to keep it going",
      value: "2",
      best: 3,
      current: 3,
      target: 5,
      unit: "week",
      thisPeriod: "3 of 5 signed cases this week",
      action: "2 more to keep it going",
    };
    states["int-record-signed-personal"] = {
      earned: true,
      detail: "Nov 9 – Nov 15",
      holder: "You",
      value: "11",
    };
    states["int-record-signed-anyone"] = {
      earned: true,
      detail: "Nov 9 – Nov 15",
      holder: "Ivy Intake",
      value: "11",
    };
  }

  const names: Record<TrophyFixtureId, { id: string; name: string; roles: DemoRole[] }> = {
    paralegal: { id: "p1", name: "Pat Paralegal", roles: ["paralegal"] },
    attorney: { id: "a1", name: "Alex Attorney", roles: ["attorney"] },
    legal_assistant: { id: "l1", name: "Lee Assistant", roles: ["legal_assistant"] },
    intake: { id: "i1", name: "Ivy Intake", roles: ["intake"] },
    dual: { id: "d1", name: "Dana Dual", roles: ["paralegal", "attorney"] },
  };
  const who = names[id];
  return baseWall({
    ...who,
    states,
    wins:
      id === "legal_assistant"
        ? [
            {
              weekStart: "2026-11-30",
              label: "Nov 30 – Dec 6",
              title: "Most texts sent",
              value: "42",
              metric: "texts",
            },
          ]
        : id === "paralegal" || id === "dual"
          ? [
              {
                weekStart: "2026-11-30",
                label: "Nov 30 – Dec 6",
                title: "Top paralegal",
                value: "112%",
                metric: "score",
              },
            ]
          : [],
    history: [
      {
        awardId: "para-unlock-demands-10",
        title: "10 or more demands in a month",
        periodLabel: "Nov 2026",
        periodStart: "2026-11",
        value: "12 demands",
      },
    ],
  });
}

export const TROPHY_FIXTURE_IDS: TrophyFixtureId[] = [
  "paralegal",
  "attorney",
  "legal_assistant",
  "intake",
  "dual",
];
