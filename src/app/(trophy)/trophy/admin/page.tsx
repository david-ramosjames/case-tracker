import { trophyPeopleFromUsers, trophyStaff } from "@/lib/trophy/staff";
import { redirect } from "next/navigation";
import { TrophyAdminView } from "@/components/trophy/trophy-admin";
import { requireSessionUser } from "@/lib/auth/session";
import { formatWeekRangeLabel, shiftWeekStart, weekStartMondayCt } from "@/lib/performance/weeks";
import { getUsers } from "@/lib/supabase/services";
import { canManageTrophyAwards } from "@/lib/trophy/access";
import {
  defaultAwardWeekStart,
  getSpotlightForWeek,
  listFiveStarReviewsSince,
} from "@/lib/trophy/repository";

export const dynamic = "force-dynamic";

export default async function TrophyAdminPage({
  searchParams,
}: {
  searchParams?: Promise<{ week?: string }>;
}) {
  const sessionUser = await requireSessionUser();
  if (!canManageTrophyAwards(sessionUser.role)) redirect("/trophy");

  const params = searchParams ? await searchParams : {};
  const current = weekStartMondayCt();
  const weekStart =
    params.week && /^\d{4}-\d{2}-\d{2}$/.test(params.week) ? params.week : defaultAwardWeekStart();
  // Keep admin focused on recent closed weeks.
  if (weekStart > current) redirect(`/trophy/admin?week=${shiftWeekStart(current, -1)}`);

  const [users, spotlight, fiveStars] = await Promise.all([
    getUsers(),
    getSpotlightForWeek(weekStart).catch(() => null),
    listFiveStarReviewsSince(weekStart).catch(() => []),
  ]);

  return (
    <TrophyAdminView
      key={weekStart}
      weekStart={weekStart}
      weekLabel={formatWeekRangeLabel(weekStart)}
      people={trophyPeopleFromUsers(await trophyStaff(users))}
      spotlight={spotlight}
      fiveStars={fiveStars.filter((row) => row.weekStart === weekStart)}
    />
  );
}