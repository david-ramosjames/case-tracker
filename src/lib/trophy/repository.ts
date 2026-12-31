import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { pages } from "./paging";
import type { Submission, historyQuery } from "./submissions";
import type { DailyReport } from "./quo-facts";
import { decodeReview, encodeReview } from "./reviews";
import { chicagoTodayYmd, shiftWeekStart, weekEndFromStart, weekStartMondayCt } from "@/lib/performance/weeks";

export function trophyDb() {
  const admin = createSupabaseAdminClient();
  if (!admin) throw new Error("Service role required for trophy awards.");
  return admin;
}

// The admin route checks the viewer's role before calling this service-only view.
export async function submissionHistory({ filter, from, to, through }: ReturnType<typeof historyQuery> & { through?: string }) {
  let query = trophyDb().from("trophy_submission_history")
    .select("id,kind,action,occurred_at,week_start,reviewed_on,case_number,submitted_by,recipients,status", { count: "exact" });
  if (filter !== "all") query = query.eq("kind", filter);
  if (through) query = query.lte("occurred_at", through);
  const { data, count, error } = await query.order("occurred_at", { ascending: false })
    .order("id", { ascending: false }).range(from, to);
  if (error || !data || count == null) throw error ?? new Error("Submission history unavailable");
  return { entries: data as Submission[], total: count };
}

export type TrophySpotlight = {
  weekStart: string;
  contactId: string;
  note: string | null;
  assignedAt: string;
};

export type TrophyFiveStarReview = {
  id: string;
  weekStart: string;
  caseId: string | null;
  caseNumber: string;
  clientNameSnapshot: string | null;
  reviewedOn: string | null;
  contactIds?: string[];
  platform?: string;
  url?: string;
  note: string | null;
  assignedAt: string;
};

export type TrophyHygieneSnapshot = {
  weekStart: string;
  contactId: string;
  noOver30: boolean;
  noNegativeSentiment: boolean;
  noNeedsResponse: boolean;
  over30Count: number;
  negativeCount: number;
  needsResponseCount: number;
};

export async function getSpotlightForWeek(weekStart: string): Promise<TrophySpotlight | null> {
  const admin = trophyDb();
  const { data, error } = await admin
    .from("trophy_week_spotlights")
    .select("week_start, contact_id, note, assigned_at")
    .eq("week_start", weekStart)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return {
    weekStart: String(data.week_start).slice(0, 10),
    contactId: String(data.contact_id),
    note: data.note == null ? null : String(data.note),
    assignedAt: String(data.assigned_at),
  };
}

export async function listSpotlightsSince(
  weekStartFrom: string,
  weekStartTo?: string,
): Promise<TrophySpotlight[]> {
  const admin = trophyDb();
  let query = admin
    .from("trophy_week_spotlights")
    .select("week_start, contact_id, note, assigned_at")
    .gte("week_start", weekStartFrom);
  if (weekStartTo) query = query.lte("week_start", weekStartTo);
  const { data, error } = await query.order("week_start", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    weekStart: String(row.week_start).slice(0, 10),
    contactId: String(row.contact_id),
    note: row.note == null ? null : String(row.note),
    assignedAt: String(row.assigned_at),
  }));
}

export async function upsertSpotlight(input: {
  weekStart: string;
  contactId: string;
  note?: string | null;
  assignedBy?: string | null;
}) {
  const admin = trophyDb();
  const { error } = await admin.from("trophy_week_spotlights").upsert(
    {
      week_start: input.weekStart,
      contact_id: input.contactId,
      note: input.note ?? null,
      assigned_by: input.assignedBy ?? null,
      assigned_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "week_start" },
  );
  if (error) throw new Error(error.message);
}

export async function removeSubmission(entry: { weekStart: string } | { reviewId: string }, actor?: string) {
  const { error } = await trophyDb().rpc("trophy_remove_submission", {
    p_week: "weekStart" in entry ? entry.weekStart : null,
    p_review: "reviewId" in entry ? entry.reviewId : null,
    p_actor: actor ?? null,
  });
  if (error) throw error;
}

export async function listFiveStarReviewsSince(weekStartFrom: string, through = "9999-12-31"): Promise<TrophyFiveStarReview[]> {
  const admin = trophyDb();
  const data = await pages((from, to) => admin
    .from("trophy_five_star_reviews")
    .select("id, week_start, case_id, case_number, client_name_snapshot, reviewed_on, note, assigned_at")
    .gte("week_start", weekStartFrom).lte("week_start", through)
    .order("week_start", { ascending: false })
    .order("assigned_at", { ascending: false }).order("id").range(from, to));
  return (data ?? []).map((row) => ({
    id: String(row.id),
    weekStart: String(row.week_start).slice(0, 10),
    caseId: row.case_id == null ? null : String(row.case_id),
    caseNumber: String(row.case_number),
    clientNameSnapshot: row.client_name_snapshot == null ? null : String(row.client_name_snapshot),
    reviewedOn: row.reviewed_on == null ? null : String(row.reviewed_on).slice(0, 10),
    ...decodeReview(row.note),
    assignedAt: String(row.assigned_at),
  }));
}

export async function saveFiveStarReview(input: {
  id?: string;
  weekStart: string;
  caseId?: string | null;
  caseNumber: string;
  clientNameSnapshot?: string | null;
  reviewedOn: string;
  platform: string;
  contactIds: string[];
  url?: string;
  note?: string | null;
  assignedBy?: string | null;
}) {
  const admin = trophyDb();
  const values = {
    week_start: input.weekStart,
    case_id: input.caseId ?? null,
    case_number: input.caseNumber,
    client_name_snapshot: input.clientNameSnapshot ?? null,
    reviewed_on: input.reviewedOn,
    note: encodeReview(input),
    assigned_by: input.assignedBy ?? null,
    assigned_at: new Date().toISOString(),
  };
  const table = admin.from("trophy_five_star_reviews");
  const { error } = await (input.id ? table.update(values).eq("id", input.id) : table.insert(values))
    .select("id").single();
  if (error?.code === "23505") return false;
  if (error) throw new Error(error.message);
  return true;
}

export async function listHygieneSnapshotsSince(weekStartFrom: string): Promise<TrophyHygieneSnapshot[]> {
  const admin = trophyDb();
  const data = await pages((from, to) => admin.from("trophy_hygiene_week_snapshots")
    .select("week_start, contact_id, no_over_30, no_negative_sentiment, no_needs_response, over_30_count, negative_count, needs_response_count, frozen_at")
    .gte("week_start", weekStartFrom).order("week_start").order("contact_id").range(from, to));
  // Older versions created synthetic rows on a later page visit. A timestamp
  // outside the closing Sunday is not proof of that week's client status.
  return data.filter((row) => row.frozen_at && chicagoTodayYmd(new Date(row.frozen_at)) === weekEndFromStart(row.week_start))
    .map((row) => ({
      weekStart: String(row.week_start).slice(0, 10),
      contactId: String(row.contact_id),
      noOver30: Boolean(row.no_over_30),
      noNegativeSentiment: Boolean(row.no_negative_sentiment),
      noNeedsResponse: Boolean(row.no_needs_response),
      over30Count: Number(row.over_30_count) || 0,
      negativeCount: Number(row.negative_count) || 0,
      needsResponseCount: Number(row.needs_response_count) || 0,
    }));
}

export async function dailyQuoReports(since: string, today: string) {
  const admin = trophyDb();
  try {
    const reports = await pages<DailyReport>((from, to) => admin.from("trophy_quo_daily_reports")
      .select("report_day,availability_complete,staff")
      .eq("firm_id", "ramosjames").eq("report_window", "prior_day")
      .gte("report_day", since).lt("report_day", today).order("report_day").range(from, to));
    return new Map(reports.map((report) => [report.report_day, report]));
  } catch (error) {
    // Existing installations can publish the other achievements before migration 100.
    const code = (error as { code?: string })?.code;
    if (code === "PGRST205" || code === "42P01") return null;
    throw error;
  }
}

export function defaultAwardWeekStart(date = new Date()) {
  // Leadership can enter awards for the review week before publication.
  return shiftWeekStart(weekStartMondayCt(date), -1);
}
