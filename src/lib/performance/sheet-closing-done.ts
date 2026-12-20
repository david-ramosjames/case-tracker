import {
  completeDeliverable,
  createDeliverable,
  DuplicateDeliverableError,
  listOpenDeliverablesForCase,
  SimilarDeliverableError,
} from "@/lib/performance/deliverables";
import { createPerformanceClient } from "@/lib/performance/db";
import { asYmdPrefix, shiftWeekStart, weekStartMondayCt } from "@/lib/performance/weeks";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const LOOKBACK_WEEKS = 8;

type ClosingCase = {
  caseId: string;
  caseNumber: string;
  clientName: string | null;
  attorneyUserId: string | null;
  paralegalUserId: string | null;
  settlementDate: string | null;
  disburseDates: string[];
};

async function doneClosingExists(caseId: string, type: "settlement" | "disbursement", day: string) {
  const client = await createPerformanceClient();
  const { data, error } = await client
    .from("performance_deliverables")
    .select("id, completed_at, planned_date")
    .eq("case_id", caseId)
    .eq("deliverable_type", type)
    .eq("workflow_status", "done");
  if (error) throw error;
  return (data ?? []).some((row) => {
    const completed = asYmdPrefix(row.completed_at);
    const planned = asYmdPrefix(row.planned_date);
    return completed === day || planned === day;
  });
}

async function markClosingDone(input: {
  closing: ClosingCase;
  type: "settlement" | "disbursement";
  day: string;
}) {
  if (await doneClosingExists(input.closing.caseId, input.type, input.day)) return false;

  const open = await listOpenDeliverablesForCase({
    caseId: input.closing.caseId,
    deliverableTypes: [input.type],
  });
  const planned = open[0];
  if (planned) {
    await completeDeliverable({
      deliverableId: planned.id,
      completionSource: "system",
      completedAt: `${input.day}T18:00:00.000Z`,
    });
    return true;
  }

  try {
    const created = await createDeliverable({
      caseId: input.closing.caseId,
      caseNumber: input.closing.caseNumber,
      clientNameSnapshot: input.closing.clientName,
      deliverableType: input.type,
      attorneyUserId: input.closing.attorneyUserId,
      assigneeUserId: input.closing.paralegalUserId,
      notes: "Counted from the settlement sheet date.",
    });
    await completeDeliverable({
      deliverableId: created.id,
      completionSource: "system",
      completedAt: `${input.day}T18:00:00.000Z`,
    });
    return true;
  } catch (error) {
    const existing =
      error instanceof DuplicateDeliverableError || error instanceof SimilarDeliverableError
        ? error.existing
        : null;
    if (!existing || existing.workflowStatus === "done") return false;
    await completeDeliverable({
      deliverableId: existing.id,
      completionSource: "system",
      completedAt: `${input.day}T18:00:00.000Z`,
    });
    return true;
  }
}

async function loadRecentSheetClosings(since: string): Promise<ClosingCase[]> {
  const admin = createSupabaseAdminClient();
  if (!admin) return [];

  const [{ data: results, error: resultsError }, { data: parties, error: partiesError }] = await Promise.all([
    admin
      .from("case_tracker_results")
      .select("case_id, tracker_entry_id, settlement_date, disburse_date")
      .or(`settlement_date.gte.${since},disburse_date.gte.${since}`),
    admin
      .from("case_tracker_disbursements")
      .select("case_id, case_number, tracker_entry_id, disburse_date")
      .gte("disburse_date", since),
  ]);
  if (resultsError) throw new Error(resultsError.message);
  if (partiesError) throw new Error(partiesError.message);

  const caseIds = new Set<string>();
  for (const row of results ?? []) {
    if (row.case_id) caseIds.add(row.case_id);
  }
  for (const row of parties ?? []) {
    if (row.case_id) caseIds.add(row.case_id);
  }
  if (caseIds.size === 0) return [];

  const ids = [...caseIds];
  const [{ data: entries, error: entriesError }, { data: cases, error: casesError }] = await Promise.all([
    admin
      .from("case_tracker_entries")
      .select("case_id, case_number, attorney_contact_id, paralegal_contact_id")
      .in("case_id", ids),
    admin.from("cases").select("id, case_number, client_name").in("id", ids),
  ]);
  if (entriesError) throw new Error(entriesError.message);
  if (casesError) throw new Error(casesError.message);

  const entryByCase = new Map((entries ?? []).map((row) => [row.case_id, row]));
  const caseById = new Map((cases ?? []).map((row) => [row.id, row]));
  const resultByCase = new Map((results ?? []).filter((row) => row.case_id).map((row) => [row.case_id, row]));
  const datesByCase = new Map<string, Set<string>>();
  for (const row of parties ?? []) {
    const day = asYmdPrefix(row.disburse_date);
    if (!row.case_id || !day || day < since) continue;
    const set = datesByCase.get(row.case_id) ?? new Set<string>();
    set.add(day);
    datesByCase.set(row.case_id, set);
  }

  return ids.flatMap((caseId) => {
    const shared = caseById.get(caseId);
    const entry = entryByCase.get(caseId);
    if (!shared && !entry) return [];
    const result = resultByCase.get(caseId);
    const settlementDate = asYmdPrefix(result?.settlement_date);
    const disburseDates = [...(datesByCase.get(caseId) ?? [])];
    const caseDisburse = asYmdPrefix(result?.disburse_date);
    if (disburseDates.length === 0 && caseDisburse && caseDisburse >= since) disburseDates.push(caseDisburse);
    return [
      {
        caseId,
        caseNumber: shared?.case_number ?? entry?.case_number ?? "",
        clientName: shared?.client_name ?? null,
        attorneyUserId: entry?.attorney_contact_id ?? null,
        paralegalUserId: entry?.paralegal_contact_id ?? null,
        settlementDate: settlementDate && settlementDate >= since ? settlementDate : null,
        disburseDates,
      },
    ];
  });
}

/** Sheet dates are done work. Complete or create the matching performance rows. */
export async function markRecentSheetClosingsDone(now = new Date()) {
  const since = shiftWeekStart(weekStartMondayCt(now), -LOOKBACK_WEEKS);
  const closings = await loadRecentSheetClosings(since);
  let completed = 0;
  for (const closing of closings) {
    if (!closing.caseNumber) continue;
    if (closing.settlementDate) {
      if (await markClosingDone({ closing, type: "settlement", day: closing.settlementDate })) completed += 1;
    }
    for (const day of closing.disburseDates) {
      if (await markClosingDone({ closing, type: "disbursement", day })) completed += 1;
    }
  }
  return { completed, cases: closings.length, since };
}
