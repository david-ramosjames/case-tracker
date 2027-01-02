import { cleanCaseNumber } from "@/lib/csv/parse";
import { type DailyCronGroup } from "@/lib/cron/daily-cron-run";
import { syncSettlementsFromGoogleSheetIfConfigured } from "@/lib/google/settlements-sync";
import { syncSlackChannelsFromGoogleSheetIfConfigured } from "@/lib/google/sheets-sync";
import { renameQuoContactsWithLanguageIfConfigured } from "@/lib/quo/rename-contacts";
import { sendSlackFieldReminders } from "@/lib/slack/field-reminder-notify";
import { sendSlackMissingFieldNotices } from "@/lib/slack/missing-field-notify";
import { cleanupStaleCompletenessFreshnessPosts } from "@/lib/slack/reminder-cleanup";
import { sendSettledUndisbursedSlackNotices } from "@/lib/slack/settled-undisbursed-notify";
import { processDailyPulseRecap } from "@/lib/slack/stage-confirmation";
import { promoteOnboardingToTreatment } from "@/lib/slack/stage-workflow";
import { remintPendingCasePathApprovals } from "@/lib/sms/casepath-remint";
import { processSmsContactGapAutomations } from "@/lib/sms/contact-gap-workflow";
import { syncQuoPhonesToTrackerIfConfigured, processSmsTimeInStageAutomations, autoRejectStaleSmsPendingApprovals } from "@/lib/sms/workflow";
import { persistSignFlowDateSignedToTrackers } from "@/lib/sign-flow/date-signed";
import { getAttorneyGoals, getCases, getSettings } from "@/lib/supabase/services";
import { errorMessage } from "@/lib/utils";

export type DailyJobStep =
  | "sheetSync"
  | "signFlowDateSync"
  | "settlementSync"
  | "quoPhoneSync"
  | "quoLanguageTag"
  | "treatmentPromotion"
  | "dailyPulse"
  | "missingFields"
  | "fieldReminders"
  | "slackReminderCleanup"
  | "settledUndisbursed"
  | "smsTimeTriggers"
  | "all";

export type DailyJobStepError = { step: string; error: string };

export type DailyJobOptions = {
  force?: boolean;
  skipSheetSync?: boolean;
  caseNumber?: string;
  dryRun?: boolean;
  /** One-time orphan sweep: page channel history for pre-ledger Case Tracker posts. */
  historyBackfill?: boolean;
};

export async function runDailyJobStep<T>(
  step: string,
  fn: () => Promise<T>,
): Promise<{ data?: T; error?: DailyJobStepError }> {
  try {
    return { data: await fn() };
  } catch (error) {
    const message = errorMessage(error);
    console.error(`Daily job step failed: ${step}`, message, error);
    return { error: { step, error: message } };
  }
}

function filterRecordsForCaseNumber(records: Awaited<ReturnType<typeof getCases>>, caseNumberParam?: string) {
  const trimmed = caseNumberParam?.trim();
  if (!trimmed) return records;
  const key = cleanCaseNumber(trimmed);
  return records.filter((record) => cleanCaseNumber(record.shared.caseNumber) === key);
}

async function runMissingFields(options: DailyJobOptions) {
  const force = options.force ?? true;
  const [records, settings] = await Promise.all([
    filterRecordsForCaseNumber(await getCases(), options.caseNumber),
    getSettings(),
  ]);

  return sendSlackMissingFieldNotices(records, {
    force,
    forceSend: force && Boolean(options.caseNumber?.trim()),
    dryRun: options.dryRun,
    settings,
    // Share batch-3 wall clock with pulse / reminders / SMS (~2–3 min each).
    maxMs: options.caseNumber ? undefined : 180_000,
  });
}

async function runSlackReminderCleanup(options: DailyJobOptions) {
  const scoped = Boolean(options.caseNumber?.trim());
  const historyBackfill = options.historyBackfill ?? scoped;
  return cleanupStaleCompletenessFreshnessPosts({
    olderThanDays: 21,
    dryRun: options.dryRun,
    caseNumber: options.caseNumber,
    // Cron: ledger-only by default. Pass historyBackfill / caseNumber for orphan sweeps.
    historyBackfill,
    lookbackDays: 400,
    maxMs: scoped ? undefined : 600_000,
    maxDeletes: scoped ? 500 : historyBackfill ? 200 : 200,
    maxMessagesPerChannel: scoped ? 500 : 250,
  });
}

async function runFieldReminders(options: DailyJobOptions) {
  const force = options.force ?? true;
  const [records, settings] = await Promise.all([
    filterRecordsForCaseNumber(await getCases(), options.caseNumber),
    getSettings(),
  ]);

  return sendSlackFieldReminders(records, {
    force,
    forceSend: force && Boolean(options.caseNumber?.trim()),
    dryRun: options.dryRun,
    // Cron (force=false) respects the settings next-batch date; manual force bypasses.
    scheduleOnly: !force,
    settings,
    maxMs: options.caseNumber ? undefined : 180_000,
  });
}

async function runSettledUndisbursed(options: DailyJobOptions) {
  const force = options.force ?? false;
  const [records, goals] = await Promise.all([
    filterRecordsForCaseNumber(await getCases(), options.caseNumber),
    getAttorneyGoals(),
  ]);

  return sendSettledUndisbursedSlackNotices(records, {
    goals,
    dryRun: options.dryRun,
    caseNumber: options.caseNumber,
    // Mon 10:00 / Wed 12:00 Central only; force/manual can send anytime.
    scheduleOnly: !force,
    force,
  });
}

async function runSheetSyncStep(options: DailyJobOptions) {
  const skipSheetSync = options.skipSheetSync ?? false;
  if (skipSheetSync) {
    return { data: { synced: 0, configured: false, dateSignedUpdated: 0 } };
  }
  return runDailyJobStep("sheetSync", syncSlackChannelsFromGoogleSheetIfConfigured);
}

/** Persist Sign Flow `leads.date_signed` onto tracker overrides (no live join needed on page loads). */
async function runSignFlowDateSyncStep(options: DailyJobOptions) {
  return runDailyJobStep("signFlowDateSync", async () => {
    const records = await getCases({ includeQuo: false, includeSignFlow: false });
    return persistSignFlowDateSignedToTrackers(records, { dryRun: options.dryRun });
  });
}

async function runSettlementSyncStep(options: DailyJobOptions) {
  const skipSheetSync = options.skipSheetSync ?? false;
  if (skipSheetSync) {
    return {
      data: {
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
      },
    };
  }
  return runDailyJobStep("settlementSync", syncSettlementsFromGoogleSheetIfConfigured);
}

function emptySettlementSyncResult(error?: string) {
  return {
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
    error,
  } as const;
}

function emptyQuoPhoneSyncResult(error?: string) {
  return {
    configured: false,
    totalContacts: 0,
    matched: 0,
    updated: 0,
    skipped: 0,
    conversationLinks: 0,
    error,
  } as const;
}

function emptyQuoLanguageTagResult(error?: string) {
  return {
    configured: false,
    totalContacts: 0,
    matched: 0,
    renamed: 0,
    skipped: 0,
    alreadyTagged: 0,
    noLanguage: 0,
    notFound: [] as string[],
    errors: [] as string[],
    details: [] as string[],
    dryRun: false,
    error,
  } as const;
}

export async function runDailyCronGroup(group: DailyCronGroup, options: DailyJobOptions = {}) {
  const force = options.force ?? true;
  const dryRun = Boolean(options.dryRun);
  const errors: DailyJobStepError[] = [];

  if (group === "quoPhoneSync") {
    // Directory phones only. Inbox walks (messages API per contact × every Quo line) are for
    // conversation-id enrichment and do not belong on the daily cron — they were timing out at 800s.
    const quoPhoneSyncResult = await runDailyJobStep("quoPhoneSync", () =>
      syncQuoPhonesToTrackerIfConfigured({ skipInboxLookups: true }),
    );
    if (quoPhoneSyncResult.error) errors.push(quoPhoneSyncResult.error);
    return {
      ok: errors.length === 0,
      group,
      quoPhoneSync:
        quoPhoneSyncResult.data ?? emptyQuoPhoneSyncResult(quoPhoneSyncResult.error?.error),
      errors: errors.length > 0 ? errors : undefined,
    };
  }

  if (group === "quoLanguageTag") {
    const quoLanguageTagResult = await runDailyJobStep("quoLanguageTag", () =>
      renameQuoContactsWithLanguageIfConfigured({ dryRun, caseNumber: options.caseNumber }),
    );
    if (quoLanguageTagResult.error) errors.push(quoLanguageTagResult.error);
    return {
      ok: errors.length === 0,
      group,
      quoLanguageTag:
        quoLanguageTagResult.data ?? emptyQuoLanguageTagResult(quoLanguageTagResult.error?.error),
      errors: errors.length > 0 ? errors : undefined,
    };
  }

  if (group === "slackChannels") {
    const sheetSyncResult = await runSheetSyncStep(options);
    if (sheetSyncResult.error) errors.push(sheetSyncResult.error);
    const signFlowDateSyncResult = await runSignFlowDateSyncStep(options);
    if (signFlowDateSyncResult.error) errors.push(signFlowDateSyncResult.error);

    return {
      ok: errors.length === 0,
      group,
      sheetSync: sheetSyncResult.data ?? { synced: 0, configured: false, error: sheetSyncResult.error?.error },
      signFlowDateSync:
        signFlowDateSyncResult.data ??
        ({ checked: 0, updated: 0, dryRun: Boolean(options.dryRun), error: signFlowDateSyncResult.error?.error } as const),
      errors: errors.length > 0 ? errors : undefined,
    };
  }

  if (group === "settlementSync") {
    const settlementSyncResult = await runSettlementSyncStep(options);
    if ("error" in settlementSyncResult && settlementSyncResult.error) errors.push(settlementSyncResult.error);

    return {
      ok: errors.length === 0,
      group,
      settlementSync:
        settlementSyncResult.data ??
        emptySettlementSyncResult(
          "error" in settlementSyncResult ? settlementSyncResult.error?.error : undefined,
        ),
      errors: errors.length > 0 ? errors : undefined,
    };
  }

  if (group === "treatmentPromotion") {
    const treatmentResult = await runDailyJobStep("treatmentPromotion", () =>
      promoteOnboardingToTreatment(undefined, { dryRun }),
    );
    if (treatmentResult.error) errors.push(treatmentResult.error);

    return {
      ok: errors.length === 0,
      group,
      treatmentPromotion: treatmentResult.data ?? { error: treatmentResult.error?.error },
      errors: errors.length > 0 ? errors : undefined,
    };
  }

  if (group === "dailyPulse") {
    const pulseResult = await runDailyJobStep("dailyPulse", () => processDailyPulseRecap({ force, dryRun }));
    if (pulseResult.error) errors.push(pulseResult.error);

    return {
      ok: errors.length === 0,
      group,
      dailyPulse: pulseResult.data ?? { error: pulseResult.error?.error },
      errors: errors.length > 0 ? errors : undefined,
    };
  }

  if (group === "missingFields") {
    const missingFieldsResult = await runDailyJobStep("missingFields", () => runMissingFields(options));
    if (missingFieldsResult.error) errors.push(missingFieldsResult.error);

    return {
      ok: errors.length === 0,
      group,
      missingFields:
        missingFieldsResult.data ??
        ({ posted: 0, skipped: 0, error: missingFieldsResult.error?.error } as const),
      errors: errors.length > 0 ? errors : undefined,
    };
  }

  if (group === "fieldReminders") {
    const fieldRemindersResult = await runDailyJobStep("fieldReminders", () => runFieldReminders(options));
    if (fieldRemindersResult.error) errors.push(fieldRemindersResult.error);

    return {
      ok: errors.length === 0,
      group,
      fieldReminders:
        fieldRemindersResult.data ??
        ({ posted: 0, skipped: 0, fields: 0, error: fieldRemindersResult.error?.error } as const),
      errors: errors.length > 0 ? errors : undefined,
    };
  }

  if (group === "settledUndisbursed") {
    const settledUndisbursedResult = await runDailyJobStep("settledUndisbursed", () =>
      runSettledUndisbursed(options),
    );
    if (settledUndisbursedResult.error) errors.push(settledUndisbursedResult.error);

    return {
      ok: errors.length === 0,
      group,
      settledUndisbursed:
        settledUndisbursedResult.data ??
        ({
          posted: 0,
          skipped: 0,
          eligible: 0,
          error: settledUndisbursedResult.error?.error,
        } as const),
      errors: errors.length > 0 ? errors : undefined,
    };
  }

  const smsTimeTriggersResult = await runDailyJobStep("smsTimeTriggers", async () => {
    const staleRejections = await autoRejectStaleSmsPendingApprovals({
      dryRun: Boolean(options.dryRun),
    });
    const timeTriggers = await processSmsTimeInStageAutomations({
      dryRun: Boolean(options.dryRun),
      caseNumber: options.caseNumber,
    });
    const contactGap = await processSmsContactGapAutomations({
      dryRun: Boolean(options.dryRun),
      caseNumber: options.caseNumber,
    });
    const casePathRemint = await remintPendingCasePathApprovals({
      dryRun: Boolean(options.dryRun),
      caseNumber: options.caseNumber,
    });
    return { ...timeTriggers, staleRejections, contactGap, casePathRemint };
  });
  if (smsTimeTriggersResult.error) errors.push(smsTimeTriggersResult.error);

  return {
    ok: errors.length === 0,
    group: "sms" as const,
    smsTimeTriggers:
      smsTimeTriggersResult.data ??
      ({ queued: 0, matched: 0, skipped: 0, automations: 0, error: smsTimeTriggersResult.error?.error } as const),
    errors: errors.length > 0 ? errors : undefined,
  };
}

export async function runDailyJob(step: DailyJobStep, options: DailyJobOptions = {}) {
  const force = options.force ?? true;
  const dryRun = Boolean(options.dryRun);
  const errors: DailyJobStepError[] = [];

  if (step === "all") {
    const quoPhoneSyncResult = await runDailyJobStep("quoPhoneSync", syncQuoPhonesToTrackerIfConfigured);
    if (quoPhoneSyncResult.error) errors.push(quoPhoneSyncResult.error);

    const quoLanguageTagResult = await runDailyJobStep("quoLanguageTag", () =>
      renameQuoContactsWithLanguageIfConfigured({ dryRun, caseNumber: options.caseNumber }),
    );
    if (quoLanguageTagResult.error) errors.push(quoLanguageTagResult.error);

    const sheetSyncResult = await runSheetSyncStep(options);
    if (sheetSyncResult.error) errors.push(sheetSyncResult.error);

    const signFlowDateSyncResult = await runSignFlowDateSyncStep(options);
    if (signFlowDateSyncResult.error) errors.push(signFlowDateSyncResult.error);

    const settlementSyncResult = await runSettlementSyncStep(options);
    if ("error" in settlementSyncResult && settlementSyncResult.error) errors.push(settlementSyncResult.error);

    const treatmentResult = await runDailyJobStep("treatmentPromotion", () =>
      promoteOnboardingToTreatment(undefined, { dryRun }),
    );
    if (treatmentResult.error) errors.push(treatmentResult.error);

    const pulseResult = await runDailyJobStep("dailyPulse", () => processDailyPulseRecap({ force, dryRun }));
    if (pulseResult.error) errors.push(pulseResult.error);

    const missingFieldsResult = await runDailyJobStep("missingFields", () => runMissingFields(options));
    if (missingFieldsResult.error) errors.push(missingFieldsResult.error);

    const fieldRemindersResult = await runDailyJobStep("fieldReminders", () => runFieldReminders(options));
    if (fieldRemindersResult.error) errors.push(fieldRemindersResult.error);

    const settledUndisbursedResult = await runDailyJobStep("settledUndisbursed", () =>
      runSettledUndisbursed(options),
    );
    if (settledUndisbursedResult.error) errors.push(settledUndisbursedResult.error);

    const smsTimeTriggersResult = await runDailyJobStep("smsTimeTriggers", async () => {
      const staleRejections = await autoRejectStaleSmsPendingApprovals({ dryRun });
      const timeTriggers = await processSmsTimeInStageAutomations({ dryRun, caseNumber: options.caseNumber });
      const contactGap = await processSmsContactGapAutomations({ dryRun, caseNumber: options.caseNumber });
      const casePathRemint = await remintPendingCasePathApprovals({ dryRun, caseNumber: options.caseNumber });
      return { ...timeTriggers, staleRejections, contactGap, casePathRemint };
    });
    if (smsTimeTriggersResult.error) errors.push(smsTimeTriggersResult.error);

    const slackRan = Boolean(
      missingFieldsResult.data ||
        fieldRemindersResult.data ||
        settledUndisbursedResult.data ||
        pulseResult.data,
    );
    const ok = errors.length === 0 || slackRan;

    return {
      ok,
      step,
      quoPhoneSync:
        quoPhoneSyncResult.data ?? emptyQuoPhoneSyncResult(quoPhoneSyncResult.error?.error),
      quoLanguageTag:
        quoLanguageTagResult.data ?? emptyQuoLanguageTagResult(quoLanguageTagResult.error?.error),
      sheetSync: sheetSyncResult.data ?? { synced: 0, configured: false, error: sheetSyncResult.error?.error },
      signFlowDateSync:
        signFlowDateSyncResult.data ??
        ({ checked: 0, updated: 0, dryRun, error: signFlowDateSyncResult.error?.error } as const),
      settlementSync:
        settlementSyncResult.data ??
        emptySettlementSyncResult(
          "error" in settlementSyncResult ? settlementSyncResult.error?.error : undefined,
        ),
      stageWorkflow: {
        treatment: treatmentResult.data ?? { error: treatmentResult.error?.error },
        pulse: pulseResult.data ?? { error: pulseResult.error?.error },
      },
      missingFields:
        missingFieldsResult.data ??
        ({ posted: 0, skipped: 0, error: missingFieldsResult.error?.error } as const),
      fieldReminders:
        fieldRemindersResult.data ??
        ({ posted: 0, skipped: 0, fields: 0, error: fieldRemindersResult.error?.error } as const),
      settledUndisbursed:
        settledUndisbursedResult.data ??
        ({ posted: 0, skipped: 0, eligible: 0, error: settledUndisbursedResult.error?.error } as const),
      smsTimeTriggers:
        smsTimeTriggersResult.data ??
        ({ queued: 0, matched: 0, skipped: 0, automations: 0, error: smsTimeTriggersResult.error?.error } as const),
      errors: errors.length > 0 ? errors : undefined,
      filter: options.caseNumber ? { caseNumber: options.caseNumber, force } : null,
    };
  }

  if (step === "sheetSync") {
    const result = await runDailyJobStep("sheetSync", () =>
      syncSlackChannelsFromGoogleSheetIfConfigured({ dryRun }),
    );
    if (result.error) {
      return { ok: false, step, dryRun, error: result.error.error, errors: [result.error] };
    }
    return { ok: true, step, dryRun, result: result.data };
  }

  if (step === "signFlowDateSync") {
    const result = await runSignFlowDateSyncStep(options);
    if (result.error) {
      return { ok: false, step, dryRun, error: result.error.error, errors: [result.error] };
    }
    return { ok: true, step, dryRun, result: result.data };
  }

  if (step === "settlementSync") {
    const result = await runDailyJobStep("settlementSync", () =>
      syncSettlementsFromGoogleSheetIfConfigured({ dryRun }),
    );
    if (result.error) {
      return { ok: false, step, dryRun, error: result.error.error, errors: [result.error] };
    }
    return { ok: true, step, dryRun, result: result.data };
  }

  if (step === "quoPhoneSync") {
    const result = await runDailyJobStep("quoPhoneSync", syncQuoPhonesToTrackerIfConfigured);
    if (result.error) {
      return { ok: false, step, dryRun, error: result.error.error, errors: [result.error] };
    }
    return { ok: true, step, dryRun, result: result.data };
  }

  if (step === "quoLanguageTag") {
    const result = await runDailyJobStep("quoLanguageTag", () =>
      renameQuoContactsWithLanguageIfConfigured({ dryRun, caseNumber: options.caseNumber }),
    );
    if (result.error) {
      return { ok: false, step, dryRun, error: result.error.error, errors: [result.error] };
    }
    return {
      ok: true,
      step,
      dryRun,
      result: result.data,
      filter: options.caseNumber ? { caseNumber: options.caseNumber, force } : null,
    };
  }

  if (step === "treatmentPromotion") {
    const result = await runDailyJobStep("treatmentPromotion", () => promoteOnboardingToTreatment(undefined, { dryRun }));
    if (result.error) {
      return { ok: false, step, dryRun, error: result.error.error, errors: [result.error] };
    }
    return { ok: true, step, dryRun, result: result.data };
  }

  if (step === "dailyPulse") {
    const result = await runDailyJobStep("dailyPulse", () => processDailyPulseRecap({ force, dryRun }));
    if (result.error) {
      return { ok: false, step, dryRun, error: result.error.error, errors: [result.error] };
    }
    return { ok: true, step, dryRun, result: result.data };
  }

  if (step === "missingFields") {
    const result = await runDailyJobStep("missingFields", () => runMissingFields(options));
    if (result.error) {
      return { ok: false, step, dryRun, error: result.error.error, errors: [result.error] };
    }
    return {
      ok: true,
      step,
      dryRun,
      result: result.data,
      filter: options.caseNumber ? { caseNumber: options.caseNumber, force } : null,
    };
  }

  if (step === "fieldReminders") {
    const result = await runDailyJobStep("fieldReminders", () => runFieldReminders(options));
    if (result.error) {
      return { ok: false, step, dryRun, error: result.error.error, errors: [result.error] };
    }
    return {
      ok: true,
      step,
      dryRun,
      result: result.data,
      filter: options.caseNumber ? { caseNumber: options.caseNumber, force } : null,
    };
  }

  if (step === "slackReminderCleanup") {
    const result = await runDailyJobStep("slackReminderCleanup", () => runSlackReminderCleanup(options));
    if (result.error) {
      return { ok: false, step, dryRun, error: result.error.error, errors: [result.error] };
    }
    return { ok: true, step, dryRun, result: result.data };
  }

  if (step === "settledUndisbursed") {
    const result = await runDailyJobStep("settledUndisbursed", () => runSettledUndisbursed(options));
    if (result.error) {
      return { ok: false, step, dryRun, error: result.error.error, errors: [result.error] };
    }
    return {
      ok: true,
      step,
      dryRun,
      result: result.data,
      filter: options.caseNumber ? { caseNumber: options.caseNumber, force } : null,
    };
  }

  if (step === "smsTimeTriggers") {
    const result = await runDailyJobStep("smsTimeTriggers", async () => {
      const staleRejections = await autoRejectStaleSmsPendingApprovals({ dryRun });
      const timeTriggers = await processSmsTimeInStageAutomations({ dryRun, caseNumber: options.caseNumber });
      const contactGap = await processSmsContactGapAutomations({ dryRun, caseNumber: options.caseNumber });
      const casePathRemint = await remintPendingCasePathApprovals({ dryRun, caseNumber: options.caseNumber });
      return { ...timeTriggers, staleRejections, contactGap, casePathRemint };
    });
    if (result.error) {
      return { ok: false, step, dryRun, error: result.error.error, errors: [result.error] };
    }
    return {
      ok: true,
      step,
      dryRun,
      result: result.data,
      filter: options.caseNumber ? { caseNumber: options.caseNumber, force } : null,
    };
  }

  return { ok: false, step, error: `Unknown step: ${step}` };
}
