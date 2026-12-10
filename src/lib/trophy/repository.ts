import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { weekStartMondayCt } from "@/lib/performance/weeks";

function requireAdmin() {
  const admin = createSupabaseAdminClient();
  if (!admin) throw new Error("Service role required for trophy awards.");
  return admin;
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

export type TrophyQuoWeekFact = {
  weekStart: string;
  contactId: string;
  callsAnswered: number;
  textsSent: number;
  daysAvailableMissedOver5: number;
};

export type TrophyIntakeWeekFact = {
  weekStart: string;
  contactId: string;
  signedCases: number;
};

export async function getSpotlightForWeek(weekStart: string): Promise<TrophySpotlight | null> {
  const admin = requireAdmin();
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
  const admin = requireAdmin();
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
  const admin = requireAdmin();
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

export async function clearSpotlight(weekStart: string) {
  const admin = requireAdmin();
  const { error } = await admin.from("trophy_week_spotlights").delete().eq("week_start", weekStart);
  if (error) throw new Error(error.message);
}

export async function listFiveStarReviewsSince(weekStartFrom: string): Promise<TrophyFiveStarReview[]> {
  const admin = requireAdmin();
  const { data, error } = await admin
    .from("trophy_five_star_reviews")
    .select("id, week_start, case_id, case_number, client_name_snapshot, reviewed_on, note, assigned_at")
    .gte("week_start", weekStartFrom)
    .order("week_start", { ascending: false })
    .order("assigned_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: String(row.id),
    weekStart: String(row.week_start).slice(0, 10),
    caseId: row.case_id == null ? null : String(row.case_id),
    caseNumber: String(row.case_number),
    clientNameSnapshot: row.client_name_snapshot == null ? null : String(row.client_name_snapshot),
    reviewedOn: row.reviewed_on == null ? null : String(row.reviewed_on).slice(0, 10),
    note: row.note == null ? null : String(row.note),
    assignedAt: String(row.assigned_at),
  }));
}

export async function addFiveStarReview(input: {
  weekStart: string;
  caseId?: string | null;
  caseNumber: string;
  clientNameSnapshot?: string | null;
  reviewedOn?: string | null;
  note?: string | null;
  assignedBy?: string | null;
}) {
  const admin = requireAdmin();
  const { error } = await admin.from("trophy_five_star_reviews").upsert(
    {
      week_start: input.weekStart,
      case_id: input.caseId ?? null,
      case_number: input.caseNumber,
      client_name_snapshot: input.clientNameSnapshot ?? null,
      reviewed_on: input.reviewedOn ?? null,
      note: input.note ?? null,
      assigned_by: input.assignedBy ?? null,
      assigned_at: new Date().toISOString(),
    },
    { onConflict: "week_start,case_number" },
  );
  if (error) throw new Error(error.message);
}

export async function deleteFiveStarReview(id: string) {
  const admin = requireAdmin();
  const { error } = await admin.from("trophy_five_star_reviews").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export async function listHygieneSnapshotsSince(weekStartFrom: string): Promise<TrophyHygieneSnapshot[]> {
  const admin = requireAdmin();
  const { data, error } = await admin
    .from("trophy_hygiene_week_snapshots")
    .select(
      "week_start, contact_id, no_over_30, no_negative_sentiment, no_needs_response, over_30_count, negative_count, needs_response_count",
    )
    .gte("week_start", weekStartFrom);
  if (error) {
    // Table may not be applied yet in every environment.
    if (/trophy_hygiene_week_snapshots|does not exist|schema cache/i.test(error.message)) return [];
    throw new Error(error.message);
  }
  return (data ?? []).map((row) => ({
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

export async function upsertHygieneSnapshots(rows: TrophyHygieneSnapshot[]) {
  if (!rows.length) return;
  const admin = requireAdmin();
  const { error } = await admin.from("trophy_hygiene_week_snapshots").upsert(
    rows.map((row) => ({
      week_start: row.weekStart,
      contact_id: row.contactId,
      no_over_30: row.noOver30,
      no_negative_sentiment: row.noNegativeSentiment,
      no_needs_response: row.noNeedsResponse,
      over_30_count: row.over30Count,
      negative_count: row.negativeCount,
      needs_response_count: row.needsResponseCount,
      frozen_at: new Date().toISOString(),
    })),
    { onConflict: "week_start,contact_id" },
  );
  if (error) throw new Error(error.message);
}

export async function listQuoWeekFactsSince(
  weekStartFrom: string,
  weekStartTo?: string,
): Promise<TrophyQuoWeekFact[]> {
  const admin = requireAdmin();
  let query = admin
    .from("trophy_quo_week_facts")
    .select("week_start, contact_id, calls_answered, texts_sent, days_available_missed_over_5")
    .gte("week_start", weekStartFrom);
  if (weekStartTo) query = query.lte("week_start", weekStartTo);
  const { data, error } = await query;
  if (error) {
    if (/trophy_quo_week_facts|does not exist|schema cache/i.test(error.message)) return [];
    throw new Error(error.message);
  }
  return (data ?? []).map((row) => ({
    weekStart: String(row.week_start).slice(0, 10),
    contactId: String(row.contact_id),
    callsAnswered: Number(row.calls_answered) || 0,
    textsSent: Number(row.texts_sent) || 0,
    daysAvailableMissedOver5: Number(row.days_available_missed_over_5) || 0,
  }));
}

export async function upsertQuoWeekFacts(rows: TrophyQuoWeekFact[]) {
  if (!rows.length) return;
  const admin = requireAdmin();
  const { error } = await admin.from("trophy_quo_week_facts").upsert(
    rows.map((row) => ({
      week_start: row.weekStart,
      contact_id: row.contactId,
      calls_answered: row.callsAnswered,
      texts_sent: row.textsSent,
      days_available_missed_over_5: row.daysAvailableMissedOver5,
      source: "case-tracker",
      updated_at: new Date().toISOString(),
    })),
    { onConflict: "week_start,contact_id" },
  );
  if (error) throw new Error(error.message);
}

export async function listIntakeWeekFactsSince(weekStartFrom: string): Promise<TrophyIntakeWeekFact[]> {
  const admin = requireAdmin();
  const { data, error } = await admin
    .from("trophy_intake_week_facts")
    .select("week_start, contact_id, signed_cases")
    .gte("week_start", weekStartFrom);
  if (error) {
    if (/trophy_intake_week_facts|does not exist|schema cache/i.test(error.message)) return [];
    throw new Error(error.message);
  }
  return (data ?? []).map((row) => ({
    weekStart: String(row.week_start).slice(0, 10),
    contactId: String(row.contact_id),
    signedCases: Number(row.signed_cases) || 0,
  }));
}

export async function upsertIntakeWeekFacts(rows: TrophyIntakeWeekFact[]) {
  if (!rows.length) return;
  const admin = requireAdmin();
  const { error } = await admin.from("trophy_intake_week_facts").upsert(
    rows.map((row) => ({
      week_start: row.weekStart,
      contact_id: row.contactId,
      signed_cases: row.signedCases,
      source: "intake-manager",
      updated_at: new Date().toISOString(),
    })),
    { onConflict: "week_start,contact_id" },
  );
  if (error) throw new Error(error.message);
}

export function defaultAwardWeekStart(date = new Date()) {
  // Assignments are for the week being celebrated: last closed week by default.
  const current = weekStartMondayCt(date);
  const [y, m, d] = current.split("-").map(Number);
  const prior = new Date(Date.UTC(y, m - 1, d - 7));
  return `${prior.getUTCFullYear()}-${String(prior.getUTCMonth() + 1).padStart(2, "0")}-${String(prior.getUTCDate()).padStart(2, "0")}`;
}
