import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { type DailyJobStepError } from "@/lib/cron/daily-jobs";

export type DailyCronGroup =
  | "quoPhoneSync"
  | "quoLanguageTag"
  | "slackChannels"
  | "settlementSync"
  | "treatmentPromotion"
  | "dailyPulse"
  | "missingFields"
  | "fieldReminders"
  | "settledUndisbursed"
  | "sms";

/**
 * Morning/afternoon chained cron groups only.
 * `slackReminderCleanup` runs on its own evening cron (`/api/cron/slack-reminder-cleanup`)
 * so channel history scans do not share the 800s morning batch budget.
 */
export const DAILY_CRON_GROUP_ORDER: DailyCronGroup[] = [
  "quoPhoneSync",
  "quoLanguageTag",
  "slackChannels",
  "settlementSync",
  "treatmentPromotion",
  "dailyPulse",
  "missingFields",
  "fieldReminders",
  "settledUndisbursed",
  "sms",
];

/**
 * Batched invocations (chained via HTTP). Keep ≤4 batches: Vercel blocks the
 * 5th same-deployment self-fetch with INFINITE_LOOP_DETECTED (508), which is
 * what stopped the 10 AM run at settlement→treatment. Heavy Quo + Sheets stay
 * alone; lighter Slack/SMS steps share the last hop.
 * Order: early syncs → settlement → stage/Slack → SMS last.
 */
export const DAILY_CRON_BATCHES: DailyCronGroup[][] = [
  ["quoPhoneSync"],
  ["quoLanguageTag", "slackChannels"],
  ["settlementSync"],
  [
    "treatmentPromotion",
    "dailyPulse",
    "missingFields",
    "fieldReminders",
    "settledUndisbursed",
    "sms",
  ],
];

/**
 * Evening Central hours for the standalone Slack reminder cleanup cron.
 * Multiple hours so the cursor-resumable sweep can finish ~1.5k channels
 * without a single 800s Vercel timeout. 8 PM → midnight covers ~5 passes.
 */
export const SLACK_REMINDER_CLEANUP_CENTRAL_HOURS = [20, 21, 22, 23, 0] as const;

/** @deprecated Prefer SLACK_REMINDER_CLEANUP_CENTRAL_HOURS */
export const SLACK_REMINDER_CLEANUP_CENTRAL_HOUR = SLACK_REMINDER_CLEANUP_CENTRAL_HOURS[0];

export function isSlackReminderCleanupWindow(now = new Date()) {
  const hour = getCentralHour(now);
  return (SLACK_REMINDER_CLEANUP_CENTRAL_HOURS as readonly number[]).includes(hour);
}

/** Batch indexes whose groups have no mutual dependency and can run in parallel. */
export const DAILY_CRON_PARALLEL_BATCH_INDEXES = new Set<number>();

export function isDailyCronBatchParallel(batchIndex: number) {
  return DAILY_CRON_PARALLEL_BATCH_INDEXES.has(batchIndex);
}

export function getBatch(batchIndex: number): DailyCronGroup[] | null {
  return DAILY_CRON_BATCHES[batchIndex] ?? null;
}

export function getFirstGroupOfBatch(batchIndex: number): DailyCronGroup | null {
  return DAILY_CRON_BATCHES[batchIndex]?.[0] ?? null;
}

export function getNextDailyCronBatchIndex(currentBatchIndex: number): number | null {
  if (currentBatchIndex < 0 || currentBatchIndex >= DAILY_CRON_BATCHES.length - 1) return null;
  return currentBatchIndex + 1;
}

export function getBatchIndexForGroup(group: DailyCronGroup): number {
  return DAILY_CRON_BATCHES.findIndex((batch) => batch.includes(group));
}

export type DailyCronRunState = {
  runId: string;
  startedAt: string;
  groups: Partial<Record<DailyCronGroup, Record<string, unknown>>>;
};

function settingsKey(runId: string) {
  return `daily_cron_run:${runId}`;
}

export function getDailyCronRunId(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Vercel crons are UTC-only, so vercel.json schedules each slot at both its CDT and CST UTC time.
 * Only the call landing in the slot's Central-time hour runs; the other is skipped.
 */
const DAILY_CRON_SLOT_CENTRAL_HOURS = { morning: 10, afternoon: 16 } as const;
export type DailyCronSlot = keyof typeof DAILY_CRON_SLOT_CENTRAL_HOURS;

export function isDailyCronSlot(value: string | null): value is DailyCronSlot {
  return value === "morning" || value === "afternoon";
}

export function getCentralHour(now = new Date()) {
  return Number(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric", hourCycle: "h23" }).format(now),
  );
}

/** Short weekday in America/Chicago (`Sun` … `Sat`). */
export function getCentralWeekdayShort(now = new Date()) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    weekday: "short",
  }).format(now);
}

/**
 * Settled-not-disbursed Slack notices: Monday 10:00 and Wednesday 12:00 Central.
 * Used by the morning daily chain (Mon) and the dedicated noon cron (Wed).
 */
export function isSettledUndisbursedSendWindow(now = new Date()) {
  const hour = getCentralHour(now);
  const weekday = getCentralWeekdayShort(now);
  return (weekday === "Mon" && hour === 10) || (weekday === "Wed" && hour === 12);
}

export function isDailyCronSlotDue(slot: DailyCronSlot, now = new Date()) {
  return getCentralHour(now) === DAILY_CRON_SLOT_CENTRAL_HOURS[slot];
}

export function getNextDailyCronGroup(current: DailyCronGroup): DailyCronGroup | null {
  const index = DAILY_CRON_GROUP_ORDER.indexOf(current);
  if (index < 0 || index >= DAILY_CRON_GROUP_ORDER.length - 1) return null;
  return DAILY_CRON_GROUP_ORDER[index + 1] ?? null;
}

export async function clearDailyCronRun(runId: string) {
  const admin = createSupabaseAdminClient();
  if (!admin) return;

  await admin.from("case_tracker_settings").delete().eq("key", settingsKey(runId));
}

export async function loadDailyCronRun(runId: string): Promise<DailyCronRunState | null> {
  const admin = createSupabaseAdminClient();
  if (!admin) return null;

  const { data } = await admin
    .from("case_tracker_settings")
    .select("value")
    .eq("key", settingsKey(runId))
    .maybeSingle();

  const value = data?.value;
  if (!value || typeof value !== "object") return null;
  return value as DailyCronRunState;
}

export async function saveDailyCronGroupResult(
  runId: string,
  group: DailyCronGroup,
  result: Record<string, unknown>,
) {
  const admin = createSupabaseAdminClient();
  if (!admin) throw new Error("Service role required to save daily cron run state.");

  const existing = (await loadDailyCronRun(runId)) ?? {
    runId,
    startedAt: new Date().toISOString(),
    groups: {},
  };

  const next: DailyCronRunState = {
    ...existing,
    runId,
    groups: {
      ...existing.groups,
      [group]: result,
    },
  };

  const { error } = await admin.from("case_tracker_settings").upsert(
    {
      key: settingsKey(runId),
      value: next,
      description: "In-progress daily cron run state for chained serverless steps.",
    },
    { onConflict: "key" },
  );
  if (error) throw new Error(error.message);
}

export function mergeDailyCronRunToAllResult(run: DailyCronRunState | null) {
  const errors: DailyJobStepError[] = [];
  let ok = true;

  for (const group of DAILY_CRON_GROUP_ORDER) {
    const groupResult = run?.groups[group];
    if (!groupResult) {
      ok = false;
      errors.push({ step: group, error: "Step did not run." });
      continue;
    }
    if (groupResult.ok === false) ok = false;
    const groupErrors = groupResult.errors as DailyJobStepError[] | undefined;
    if (groupErrors?.length) {
      ok = false;
      errors.push(...groupErrors);
    }
  }

  const quoPhone = run?.groups.quoPhoneSync;
  const quoLanguage = run?.groups.quoLanguageTag;
  const slackChannels = run?.groups.slackChannels;
  const settlement = run?.groups.settlementSync;
  const treatment = run?.groups.treatmentPromotion;
  const pulse = run?.groups.dailyPulse;
  const missingFields = run?.groups.missingFields;
  const fieldReminders = run?.groups.fieldReminders;
  const settledUndisbursed = run?.groups.settledUndisbursed;
  const sms = run?.groups.sms;

  return {
    ok,
    step: "all" as const,
    quoPhoneSync:
      (quoPhone?.quoPhoneSync as Record<string, unknown>) ??
      ({
        configured: false,
        totalContacts: 0,
        matched: 0,
        updated: 0,
        skipped: 0,
        conversationLinks: 0,
      } as const),
    quoLanguageTag:
      (quoLanguage?.quoLanguageTag as Record<string, unknown>) ??
      ({
        configured: false,
        totalContacts: 0,
        matched: 0,
        renamed: 0,
        skipped: 0,
        alreadyTagged: 0,
        noLanguage: 0,
        notFound: [],
        errors: [],
        details: [],
      } as const),
    sheetSync: (slackChannels?.sheetSync as Record<string, unknown>) ?? { synced: 0, configured: false },
    signFlowDateSync:
      (slackChannels?.signFlowDateSync as Record<string, unknown>) ??
      ({ checked: 0, updated: 0, dryRun: false } as const),
    settlementSync:
      (settlement?.settlementSync as Record<string, unknown>) ??
      ({
        configured: false,
        casesProcessed: 0,
        disbursementsSynced: 0,
        settlementsUpdated: 0,
        stagesAutoSettled: 0,
        stagesRestored: 0,
        skippedNoTracker: 0,
        skippedFinancialLocked: 0,
        skippedUnchanged: 0,
        sheetCasesFound: 0,
        details: [],
      } as const),
    stageWorkflow: {
      treatment: (treatment?.treatmentPromotion as Record<string, unknown>) ?? {},
      pulse: (pulse?.dailyPulse as Record<string, unknown>) ?? {},
    },
    missingFields: (missingFields?.missingFields as Record<string, unknown>) ?? { posted: 0, skipped: 0 },
    fieldReminders:
      (fieldReminders?.fieldReminders as Record<string, unknown>) ?? { posted: 0, skipped: 0, fields: 0 },
    settledUndisbursed:
      (settledUndisbursed?.settledUndisbursed as Record<string, unknown>) ??
      ({ posted: 0, skipped: 0, eligible: 0 } as const),
    smsTimeTriggers:
      (sms?.smsTimeTriggers as Record<string, unknown>) ?? { queued: 0, matched: 0, skipped: 0, automations: 0 },
    errors: errors.length > 0 ? errors : undefined,
    runId: run?.runId,
  };
}
