import { shiftWeekStart, type WeekMetricBag } from "./compute";
import { buildTrophyWall, type TrophyPerson, type Week } from "./wall";
import { buildWeeklyWinners } from "./weekly-winners";
import type { Bank } from "./bank";
import { pointCredits } from "./point-credits";

// Only imported by the non-production /trophy-preview route. All demo roles
// use the same reporting periods, coworkers, rules and shared office results.
const people: TrophyPerson[] = [
  { id: "paralegal", name: "Maya Flores", roles: ["paralegal"] },
  { id: "attorney", name: "Gabriel Cruz", roles: ["attorney"] },
  { id: "legal_assistant", name: "Nina Patel", roles: ["legal_assistant"] },
  { id: "closings", name: "Ana (sample)", roles: ["legal_assistant"] },
  { id: "intake", name: "Sam Rivera", roles: ["intake"] },
  { id: "dual", name: "Leah Brooks", roles: ["paralegal", "legal_assistant"] },
  { id: "new", name: "Alex Chen (new hire)", roles: ["paralegal"] },
];
const currentWeek = "2026-11-16";
const starts = Array.from({ length: 46 }, (_, i) => shiftWeekStart(currentWeek, i - 45));

function sampleWeeks(person: TrophyPerson): Week[] {
  const dual = person.id === "dual";
  return starts.map((start, i) => {
    const back = starts.length - i - 1;
    const open = back === 0;
    if (person.id === "closings") return {
      start, handlesDisbursements: true, values: {
        disbursement: back === 4 ? 0 : 4, reviews: back === 2 ? 0 : open ? 3 : 1,
      },
    };
    const goals = { demand_sent: dual ? 5 : 4, lawsuit_filed: 3 };
    if (person.id === "new") return {
      start, goals, eligible: open, values: open ? { overall: 0.18, demand_sent: 1, lawsuit_filed: 0, discovery_responses: 0, lit_event_scheduled: 0, reviews: 0 } : {},
    };
    return {
      start, goals, values: {
        overall: open ? 0.86 : back % 5 === 0 ? 1 : dual ? (back % 3 === 0 ? 1.31 : 1.08) : person.id === "attorney" ? 1.18 : 1.26,
        demand_sent: open ? 3 : back === 9 ? 1 : dual ? (back === 6 ? 10 : 6) : 5,
        lawsuit_filed: open ? 1 : back === 1 ? 2 : back > 2 ? 1 : 3,
        discovery_responses: open ? 1 : back === 12 ? 0 : 2,
        lit_event_scheduled: open ? 0 : back === 3 ? 1 : dual ? 6 : back > 3 ? 3 : 5,
        lit_completed_combined: open ? 4 : back === 8 ? 1 : 4,
        settlement: open ? 1 : back === 5 ? 0 : 1,
        disbursement: open ? 0 : back === 4 ? 0 : 2,
        signed: person.roles.some((r) => r === "legal_assistant" || r === "intake")
          ? (open ? 4 : back === 5 ? 0 : 7) : undefined,
        reviews: open ? 1 : back % 3 === 0 ? 0 : back % 2 === 0 ? 2 : 1,
        coverage: back === 9 ? 1 : 0,
        contact: back === 2 ? 1 : 0,
        sentiment: back === 17 ? 1 : 0,
        calls: dual ? 310 : 360 + i, texts: dual ? 426 : 380,
      },
    };
  });
}

export function trophyFixture(id: string, review = false) {
  const person = people.find((p) => p.id === id) ?? people[0];
  const weeksByPerson = new Map(people.map((p) => [p.id, sampleWeeks(p)]));
  const bagsByPerson = new Map<string, WeekMetricBag[]>();
  const quoFacts = [];
  for (const p of people) {
    if (p.id === "closings") continue;
    const weeks = weeksByPerson.get(p.id)!;
    bagsByPerson.set(p.id, weeks.map(({ start, values }) => ({
      weekStart: start, ...values, overall: values.overall ?? null,
    })));
    if (p.roles.includes("legal_assistant") || p.roles.includes("intake")) {
      for (const week of weeks) quoFacts.push({
        weekStart: week.start, contactId: p.id,
        callsAnswered: week.values.calls!, textsSent: week.values.texts!,
      });
    }
  }
  const winners = buildWeeklyWinners({
    people, bagsByPerson, quoFacts, currentWeekStart: currentWeek, weeks: starts.length - 1,
    spotlightsByWeek: new Map([
      [starts.at(-2)!, { contactId: "intake", name: "Sam Rivera", note: "Thank you for making every caller feel welcome." }],
      [starts.at(-3)!, { contactId: "paralegal", name: "Maya Flores" }],
    ]),
  });
  const firmWeeks = starts.map((start, i) => {
    const back = starts.length - i - 1;
    return {
      start, values: {
        lit_completed_combined: back === 6 ? 11 : back === 0 ? 10 : 15,
        settlement: back === 9 ? 2 : back === 0 ? 3 : 7,
        disbursement: back === 4 ? 0 : 4,
        reviews: back === 2 ? 0 : 4, lawsuit_filed: 7, demand_sent: 6,
        discovery_responses: 9, lit_event_scheduled: 14,
      },
    };
  });
  const pending = starts.at(-2)!;
  if (review) {
    for (const weeks of weeksByPerson.values()) weeks.at(-2)!.provisional = true;
    winners.shift();
  }
  const wall = buildTrophyWall({
    viewerId: person.id, selectable: people, person, people, currentWeek, weeksByPerson, winners, firmWeeks: firmWeeks.map((w) => ({ ...w, provisional: review && w.start === pending })),
    care: person.id === "closings" || person.roles.every((r) => r === "intake") ? undefined : { assigned: id === "new" ? 0 : 28, contact: 0, sentiment: 0, responses: 2 },
    signedMonths: [
      { start: "2026-09-01", value: 51 }, { start: "2026-10-01", value: 47 },
      { start: "2026-11-01", open: true, value: 38 },
    ],
    quarters: [
      { start: "2026-04-01", value: 1062000, goal: 1000000 },
      { start: "2026-07-01", value: 1189000, goal: 1100000 },
      { start: "2026-10-01", open: true, value: 957624.50, goal: 1200000, projectedRatio: 1.087 },
    ],
  });
  if (review) wall.review = {
    week: pending, stage: "review", personal: weeksByPerson.get(person.id)!.at(-2)!.values,
    firm: firmWeeks.at(-2)!.values, care: wall.care && { ...wall.care, responses: 1,
      sentiment: person.roles.some((r) => r === "attorney" || r === "paralegal") ? 0 : undefined },
  };
  return wall;
}

export function sampleBank(wall: ReturnType<typeof trophyFixture>): Bank {
  const firstWeek = shiftWeekStart(currentWeek, -8);
  const weeks = sampleWeeks(wall.person);
  if (wall.review) weeks.at(-2)!.provisional = true;
  const credits = pointCredits(wall.person.id, wall.personal, weeks, currentWeek, firstWeek)
    .map(row => ({ key: row.win_key, week: row.week_start, points: row.points }));
  return { firstWeek, currentWeek, credits, items: [], purchases: [], linked: true, manage: false, canBuy: false };
}
