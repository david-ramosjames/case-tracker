import { shiftWeekStart } from "@/lib/performance/weeks";
import { getUsers } from "@/lib/supabase/services";
import { listQuoWeekFactsSince, listSpotlightsSince } from "./repository";
import { scoreData } from "./score-data";
import { trophyPeopleFromUsers, trophyStaff } from "./staff";
import { buildWeeklyWinners } from "./weekly-winners";

export async function loadWeeklyWinnersForWeek(weekStart: string) {
  const currentWeekStart = shiftWeekStart(weekStart, 1);
  const staff = await trophyStaff(await getUsers());
  const people = trophyPeopleFromUsers(staff);
  const [{ bagsByPerson, eligible }, quoFacts, spots] = await Promise.all([
    scoreData(people, currentWeekStart, weekStart),
    listQuoWeekFactsSince(weekStart, weekStart).catch(() => []),
    listSpotlightsSince(weekStart, weekStart).catch(() => []),
  ]);
  return buildWeeklyWinners({
    people, eligible, bagsByPerson, quoFacts, currentWeekStart, weekStarts: [weekStart],
    spotlightsByWeek: new Map(spots.map((s) => [
      s.weekStart, { contactId: s.contactId, name: staff.find((u) => u.id === s.contactId)?.name ?? "Staff" },
    ])),
  })[0];
}