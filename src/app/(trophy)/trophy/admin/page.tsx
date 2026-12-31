import { disbursementAssistantId, trophyPeopleFromUsers, trophyStaff } from "@/lib/trophy/staff";
import { redirect } from "next/navigation";
import { TrophyAdminView } from "@/components/trophy/trophy-admin";
import { SubmissionHistory } from "@/components/trophy/submission-history";
import { TermsLog } from "@/components/trophy/terms-log";
import { historyQuery } from "@/lib/trophy/submissions";
import { requireSessionUser } from "@/lib/auth/session";
import { formatWeekRangeLabel, shiftWeekStart, weekStartMondayCt } from "@/lib/performance/weeks";
import { hasContactRole } from "@/lib/contacts/roles";
import { isMonday, trophyClock } from "@/lib/trophy/clock";
import { readFrame } from "@/lib/trophy/publish";
import { missingPhoneResults } from "@/lib/trophy/quo-facts";
import { allowedCorrections } from "@/lib/trophy/snapshots";
import { reviewRecipients } from "@/lib/trophy/reviews";
import { TrophyOperations } from "@/components/trophy/trophy-operations";
import { canControlTrophySlack, canManageTrophyAwards, canViewSubmissionHistory } from "@/lib/trophy/access";
import { adminSlackSettings } from "@/lib/trophy/slack-delivery";
import { TrophySlackSetting } from "@/components/trophy/trophy-slack-setting";
import { FIRST_REPORTING_WEEK } from "@/lib/trophy/catalog";
import {
  defaultAwardWeekStart,
  getSpotlightForWeek,
  listFiveStarReviewsSince,
  submissionHistory,
  trophyDb,
} from "@/lib/trophy/repository";

export const dynamic = "force-dynamic";

export default async function TrophyAdminPage({
  searchParams,
}: {
  searchParams?: Promise<{ week?: string; history?: string; page?: string; agreements?: string }>;
}) {
  const sessionUser = await requireSessionUser();
  if (!canManageTrophyAwards(sessionUser.role)) redirect("/trophy");

  const params = searchParams ? await searchParams : {};
  const current = weekStartMondayCt();
  const weekStart =
    params.week && isMonday(params.week) && params.week >= FIRST_REPORTING_WEEK ? params.week : defaultAwardWeekStart();
  // Keep admin focused on recent closed weeks.
  if (weekStart > current) redirect(`/trophy/admin?week=${shiftWeekStart(current, -1)}`);

  const showHistory = canViewSubmissionHistory(sessionUser.role);
  if (params.agreements === "1") {
    if (!showHistory) redirect("/trophy/admin");
    return <TermsLog week={weekStart} page={params.page} />;
  }
  if (params.history && !showHistory) redirect("/trophy/admin");

  // The selected week is for editing awards. The log always spans all weeks.
  const query = historyQuery(params.history, params.page);
  const controls = canControlTrophySlack(sessionUser) && process.env.VERCEL_ENV === "production";
  const [staff, spotlight, fiveStars, frame, slack, reviews, history] = await Promise.all([
    trophyStaff(),
    getSpotlightForWeek(weekStart).catch(() => undefined),
    listFiveStarReviewsSince(weekStart, weekStart).catch(() => []),
    readFrame(weekStart).catch(() => undefined),
    controls ? adminSlackSettings().catch(() => null) : null,
    showHistory ? trophyDb().from("trophy_redemption_reviews").select("id", { head: true, count: "exact" })
      .is("reviewed_at", null) : null,
    showHistory ? submissionHistory(query).catch(() => null) : null,
  ]);

  const clock = trophyClock();
  const people = trophyPeopleFromUsers(staff);
  const closingId = disbursementAssistantId(staff, people, weekStart);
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
      submissionLog={showHistory && <SubmissionHistory week={weekStart} query={query} result={history} />}
      reviewCount={reviews?.count ?? undefined}
      slack={controls && <TrophySlackSetting initial={slack} />}
      weekStart={weekStart}
      weekLabel={formatWeekRangeLabel(weekStart)}
      people={people}
      closingId={closingId}
      operations={<TrophyOperations week={weekStart} results={results}
        phones={weekStart === clock.prior && clock.publish && !!frame && missingPhoneResults(frame)}
        missed={weekStart < current && (!frame || frame.stage === "review" || frame.stage === "current") &&
          (weekStart < clock.prior || clock.publish)}
        directory={staff.map((p) => ({ id: p.id, name: p.name, enabled: !!p.intakeAccess, fixed: hasContactRole(p, "intake") }))} />}
      spotlight={spotlight}
      fiveStars={fiveStars.filter(row => row.weekStart === weekStart).map(row => {
        const saved = frame?.closingReviews?.[row.id];
        return saved?.assignedAt !== row.assignedAt || !row.contactIds ? row :
          { ...row, contactIds: reviewRecipients(row.contactIds, closingId, saved.counts) };
      })}
    />
  );
}
