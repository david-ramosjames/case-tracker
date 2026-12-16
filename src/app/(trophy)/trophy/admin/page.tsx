import { trophyPeopleFromUsers, trophyStaff } from "@/lib/trophy/staff";
import { redirect } from "next/navigation";
import { TrophyAdminView } from "@/components/trophy/trophy-admin";
import { requireSessionUser } from "@/lib/auth/session";
import { formatWeekRangeLabel, shiftWeekStart, weekStartMondayCt } from "@/lib/performance/weeks";
import { hasContactRole } from "@/lib/contacts/roles";
import { isMonday, trophyClock } from "@/lib/trophy/clock";
import { readFrame } from "@/lib/trophy/publish";
import { allowedCorrections } from "@/lib/trophy/snapshots";
import { TrophyOperations } from "@/components/trophy/trophy-operations";
import { canManageTrophyAwards } from "@/lib/trophy/access";
import { FIRST_REPORTING_WEEK } from "@/lib/trophy/catalog";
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
    params.week && isMonday(params.week) && params.week >= FIRST_REPORTING_WEEK ? params.week : defaultAwardWeekStart();
  // Keep admin focused on recent closed weeks.
  if (weekStart > current) redirect(`/trophy/admin?week=${shiftWeekStart(current, -1)}`);

  const [staff, spotlight, fiveStars, frame] = await Promise.all([
    trophyStaff(),
    getSpotlightForWeek(weekStart).catch(() => null),
    listFiveStarReviewsSince(weekStart, weekStart).catch(() => []),
    readFrame(weekStart).catch(() => undefined),
  ]);

  const clock = trophyClock();
  const results = frame?.stage === "final" ? ["firm", ...Object.keys(frame.staff)].map((id) => {
    const row = frame.staff[id];
    const values = row?.week.values ?? frame.firm.values;
    return { id, name: row?.person.name ?? "Firm", fields: allowedCorrections(frame, id).map((key) => ({
      key, value: key === "responses" ? row?.care?.responses : values[key],
    })) };
  }).filter((r) => r.fields.length) : [];
  return (
    <TrophyAdminView
      key={weekStart}
      weekStart={weekStart}
      weekLabel={formatWeekRangeLabel(weekStart)}
      people={trophyPeopleFromUsers(staff)}
      operations={<TrophyOperations week={weekStart} results={results}
        missed={weekStart < current && (!frame || frame.stage === "review" || frame.stage === "current") &&
          (weekStart < clock.prior || clock.publish)}
        directory={staff.map((p) => ({ id: p.id, name: p.name, enabled: !!p.intakeAccess, fixed: hasContactRole(p, "intake") }))} />}
      spotlight={spotlight}
      fiveStars={fiveStars.filter((row) => row.weekStart === weekStart)}
    />
  );
}
