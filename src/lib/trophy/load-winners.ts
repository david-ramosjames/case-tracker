import { listCommitmentsSince } from "@/lib/performance/deliverables";
import { historicActualsByWeekForPerson } from "@/lib/performance/person-historic-actuals";
import { listPerformanceTargets } from "@/lib/performance/targets";
import { listWeekPairMetricsForPairs, listWeekPairsInRange } from "@/lib/performance/week-pairs";
import { shiftWeekStart, weekStartMondayCt } from "@/lib/performance/weeks";
import { getUsers } from "@/lib/supabase/services";
import { listQuoWeekFactsSince, listSpotlightsSince } from "@/lib/trophy/repository";
import { bagsFromScorecardInputs, trophyPeopleFromUsers } from "@/lib/trophy/wall";
import { buildWeeklyWinners, type WeeklyWinnersWeek } from "@/lib/trophy/weekly-winners";

/** Winners for one closed week, queried on demand (used when someone steps back in time). */
export async function loadWeeklyWinnersForWeek(weekStart: string): Promise<WeeklyWinnersWeek> {
  const currentWeekStart = weekStartMondayCt();
  const lastWeekStart = shiftWeekStart(currentWeekStart, -1);

  const [users, targets, pairs, commitments, quoFacts, spotlights] = await Promise.all([
    getUsers(),
    listPerformanceTargets().catch(() => []),
    listWeekPairsInRange(weekStart, weekStart).catch(() => []),
    listCommitmentsSince(weekStart).catch(() => []),
    listQuoWeekFactsSince(weekStart, weekStart).catch(() => []),
    listSpotlightsSince(weekStart, weekStart).catch(() => []),
  ]);
  const people = trophyPeopleFromUsers(users);
  const metrics = await listWeekPairMetricsForPairs(pairs.map((pair) => pair.id)).catch(() => []);

  const bagsByPerson = new Map<string, ReturnType<typeof bagsFromScorecardInputs>>();
  for (const person of people) {
    if (!person.roles.includes("paralegal") && !person.roles.includes("attorney")) continue;
    const role = person.roles.includes("paralegal") ? "paralegal" : "attorney";
    bagsByPerson.set(
      person.id,
      bagsFromScorecardInputs({
        role,
        personId: person.id,
        weekStarts: [weekStart],
        historic: historicActualsByWeekForPerson({ role, personId: person.id, pairs, metrics }),
        deliverables: [],
        commitments,
        targets,
        currentWeekStart,
        lastWeekStart,
      }),
    );
  }

  const nameById = new Map(people.map((person) => [person.id, person.name]));
  const [week] = buildWeeklyWinners({
    people,
    bagsByPerson,
    quoFacts,
    spotlightsByWeek: new Map(
      spotlights.map((row) => [
        row.weekStart,
        { contactId: row.contactId, name: nameById.get(row.contactId) ?? "Staff" },
      ]),
    ),
    currentWeekStart,
    weekStarts: [weekStart],
  });
  return week!;
}
