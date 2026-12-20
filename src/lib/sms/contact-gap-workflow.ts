import { getAppOriginForNotifications } from "@/lib/auth/redirect-url";
import { cleanCaseNumber } from "@/lib/csv/parse";
import {
  clientContactDates,
  daysSinceContact,
} from "@/lib/client-contact/types";
import { listClientContactSummaries } from "@/lib/client-contact/repository";
import { personalizeCasePathLink, personalizeCasePathUrlsInText } from "@/lib/casepath/visit-link";
import { isSmsActivePipelineCase } from "@/lib/sms/automation-match";
import {
  CONTACT_GAP_SCRIPT_COUNT,
  advanceContactGapStep,
  caseAgeDays,
  isContactGapQueueWeekday,
  resolveContactGapQueueAction,
} from "@/lib/sms/contact-gap";
import {
  clearContactGapPending,
  findContactGapStateByPendingApproval,
  getContactGapScript,
  getContactGapSettings,
  listContactGapScripts,
  listContactGapStatesForCases,
  markContactGapSent,
  upsertContactGapPending,
} from "@/lib/sms/contact-gap-store";
import { getSmsRecipients } from "@/lib/sms/recipients";
import { renderSmsMessage } from "@/lib/sms/message-template";
import { isSlackEnabled, getSmsApprovalSlackChannelId } from "@/lib/slack/config";
import { postSlackMessage } from "@/lib/slack/client";
import { getSlackChannelForCaseNumber } from "@/lib/slack/channels";
import {
  createSmsPendingApproval,
  updateSmsPendingApproval,
  type SmsPendingApproval,
} from "@/lib/supabase/sms-automations";
import { getCases } from "@/lib/supabase/services";
import { type CaseRecord } from "@/lib/types";

function resolveClientLanguage(record: CaseRecord): "en" | "es" {
  return record.shared.preferredLanguage === "es" ? "es" : "en";
}

async function resolveApprovalChannelId(caseNumber: string) {
  const configured = getSmsApprovalSlackChannelId();
  if (configured) return configured;
  const mapping = await getSlackChannelForCaseNumber(caseNumber);
  return mapping?.slackChannelId ?? null;
}

async function withFreshQuoContacts(record: CaseRecord): Promise<CaseRecord> {
  const trackerId = record.tracker.id;
  if (!trackerId) return record;
  try {
    const { listQuoContactsByTrackerIds } = await import("@/lib/supabase/quo-contacts");
    const byTracker = await listQuoContactsByTrackerIds([trackerId]);
    const contacts = byTracker.get(trackerId);
    if (!contacts) return record;
    return {
      ...record,
      tracker: {
        ...record.tracker,
        quoContacts: contacts,
      },
    };
  } catch {
    return record;
  }
}

export function buildContactGapApprovalSlackMessage(input: {
  approval: SmsPendingApproval;
  appUrl: string;
}) {
  const languageLabel = input.approval.language === "es" ? "Spanish" : "English";
  const recipientLabel = input.approval.quoContactName
    ? `${input.approval.quoContactName} · \`${input.approval.phone}\``
    : `\`${input.approval.phone}\``;
  const step = input.approval.contactGapStep;
  const of = input.approval.contactGapOf ?? CONTACT_GAP_SCRIPT_COUNT;
  const checkpoint = input.approval.contactGapCheckpoint;
  const sequenceLine =
    step != null
      ? `Contact-gap sequence: *${step} of ${of}*${checkpoint != null ? ` · day-${checkpoint} checkpoint` : ""}`
      : "Contact-gap sequence";

  return [
    "*Pending client SMS — not sent yet.*",
    `Case *#${input.approval.caseNumber}* · ${input.approval.clientName ?? "Client"}`,
    sequenceLine,
    `To: ${recipientLabel} (${languageLabel})`,
    "",
    "*Message preview:*",
    "```",
    input.approval.messageBody,
    "```",
    "",
    "Reply in this thread with ✅ or `approve` / `send` to send via Quo.",
    "Reply `no` or `reject` to cancel.",
    `<${input.appUrl}/cases/${input.approval.caseId}|Open case>`,
  ].join("\n");
}

async function buildContactGapMessage(
  record: CaseRecord,
  phone: string,
  script: Awaited<ReturnType<typeof getContactGapScript>>,
) {
  if (!script) throw new Error("Missing contact-gap script.");
  const language = resolveClientLanguage(record);
  const template = language === "es" ? script.messageEs : script.messageEn;
  const sharedLink = language === "es" ? script.youtubeUrlEs : script.youtubeUrlEn;
  const youtubeUrl = await personalizeCasePathLink({
    url: sharedLink,
    caseNumber: record.shared.caseNumber,
    phone,
  });
  const rendered = renderSmsMessage(template, {
    clientName: record.shared.clientName,
    caseNumber: record.shared.caseNumber,
    fromStage: record.tracker.caseStage,
    toStage: record.tracker.caseStage,
    language,
    youtubeUrl,
  });
  return personalizeCasePathUrlsInText({
    text: rendered,
    caseNumber: record.shared.caseNumber,
    phone,
    lang: language,
  });
}

/**
 * Daily: for active pipeline cases past N / 2N / 3N… days without qualifying contact
 * (and older than min case age), queue the next rotating playlist SMS for Slack approval.
 * Settings live on /client-sms (checkpoint days, min case age, attorney exclusions).
 */
export async function processSmsContactGapAutomations(options?: {
  dryRun?: boolean;
  caseNumber?: string;
}) {
  if (!isSlackEnabled()) {
    return { queued: 0, matched: 0, skipped: 0, reason: "slack_disabled" as const };
  }

  const settings = await getContactGapSettings();
  if (!settings.enabled) {
    return { queued: 0, matched: 0, skipped: 0, reason: "disabled" as const };
  }
  // Weekend skip: Friday-due gaps wait until Monday morning cron.
  if (!isContactGapQueueWeekday()) {
    return { queued: 0, matched: 0, skipped: 0, reason: "weekend" as const };
  }

  const scripts = await listContactGapScripts();
  const enabledSteps = new Set(scripts.filter((s) => s.enabled).map((s) => s.step));
  if (enabledSteps.size === 0) {
    return { queued: 0, matched: 0, skipped: 0, reason: "no_scripts" as const };
  }

  const excludedAttorneys = new Set(settings.excludedAttorneyContactIds);
  const caseFilter = options?.caseNumber?.trim();
  const caseKey = caseFilter ? cleanCaseNumber(caseFilter) : null;
  let records = (await getCases()).filter((record) => {
    if (!isSmsActivePipelineCase(record)) return false;
    if (excludedAttorneys.has(record.shared.attorneyId)) return false;
    const age = caseAgeDays(record.shared.createdAt);
    if (age == null || age < settings.minCaseAgeDays) return false;
    return true;
  });
  if (caseKey) {
    records = records.filter((record) => cleanCaseNumber(record.shared.caseNumber) === caseKey);
  }

  const summaries = await listClientContactSummaries(records.map((r) => r.shared.caseNumber));
  const states = await listContactGapStatesForCases(records.map((r) => r.shared.id));

  let queued = 0;
  let matched = 0;
  let skipped = 0;
  const appUrl = getAppOriginForNotifications() ?? "";

  for (const record of records) {
    const summary = summaries.get(cleanCaseNumber(record.shared.caseNumber)) ?? null;
    const dates = clientContactDates(summary, { qualifying: true });
    const days = daysSinceContact(dates.lastInteraction);

    const recordWithContacts = await withFreshQuoContacts(record);
    const recipients = getSmsRecipients(recordWithContacts);
    if (recipients.length === 0) {
      skipped += 1;
      continue;
    }

    const channelId = await resolveApprovalChannelId(record.shared.caseNumber);
    if (!channelId) {
      skipped += 1;
      continue;
    }

    for (const recipient of recipients) {
      const stateKey = `${record.shared.id}::${recipient.phone}`;
      const state = states.get(stateKey) ?? null;
      const decision = resolveContactGapQueueAction({
        daysWithoutContact: days,
        lastInteractionAt: dates.lastInteraction,
        state,
        checkpointDays: settings.checkpointDays,
      });

      if (decision.action !== "queue" || decision.step == null || decision.checkpoint == null) {
        skipped += 1;
        continue;
      }
      if (!enabledSteps.has(decision.step)) {
        skipped += 1;
        continue;
      }

      matched += 1;
      if (options?.dryRun) {
        queued += 1;
        continue;
      }

      const script = scripts.find((s) => s.step === decision.step) ?? (await getContactGapScript(decision.step));
      if (!script?.enabled) {
        skipped += 1;
        continue;
      }

      // Gap reset (new lawyer/client contact) supersedes any intentionally left-pending Slack
      // approval so Approve on the old thread cannot send or corrupt the new checkpoint.
      if (decision.resetGap && state?.pendingApprovalId) {
        await updateSmsPendingApproval(state.pendingApprovalId, {
          status: "rejected",
          errorMessage:
            "Superseded: client contact reset the gap; a new day-28 approval will be queued separately.",
        });
      }

      const messageBody = await buildContactGapMessage(recordWithContacts, recipient.phone, script);
      const approval = await createSmsPendingApproval({
        caseId: recordWithContacts.shared.id,
        trackerEntryId: recordWithContacts.tracker.id,
        automationId: null,
        caseNumber: recordWithContacts.shared.caseNumber,
        clientName: recordWithContacts.shared.clientName,
        phone: recipient.phone,
        quoContactId: recipient.quoContactId,
        quoContactName: recipient.displayName,
        language: resolveClientLanguage(recordWithContacts),
        messageBody,
        fromStage: recordWithContacts.tracker.caseStage,
        toStage: recordWithContacts.tracker.caseStage,
        contactGapStep: decision.step,
        contactGapOf: CONTACT_GAP_SCRIPT_COUNT,
        contactGapCheckpoint: decision.checkpoint,
      });

      const slackText = buildContactGapApprovalSlackMessage({ approval, appUrl });
      const posted = await postSlackMessage({ channel: channelId, text: slackText });
      if (!posted?.ts) {
        skipped += 1;
        continue;
      }

      await updateSmsPendingApproval(approval.id, {
        slackChannelId: channelId,
        slackThreadTs: posted.ts,
      });

      await upsertContactGapPending({
        caseId: record.shared.id,
        phone: recipient.phone,
        nextStep: decision.step,
        gapAnchorInteractionAt: decision.gapAnchorInteractionAt ?? null,
        sentCheckpoint: decision.resetGap ? 0 : state?.sentCheckpoint ?? 0,
        pendingApprovalId: approval.id,
        pendingCheckpoint: decision.checkpoint,
      });

      states.set(stateKey, {
        caseId: record.shared.id,
        phone: recipient.phone,
        nextStep: decision.step,
        gapAnchorInteractionAt: decision.gapAnchorInteractionAt ?? null,
        sentCheckpoint: decision.resetGap ? 0 : state?.sentCheckpoint ?? 0,
        pendingApprovalId: approval.id,
        pendingCheckpoint: decision.checkpoint,
      });

      queued += 1;
    }
  }

  return { queued, matched, skipped, dryRun: Boolean(options?.dryRun) };
}

/** After Quo send succeeds for a contact-gap approval, advance playlist + checkpoint. */
export async function finalizeContactGapAfterSend(approval: SmsPendingApproval) {
  if (approval.contactGapStep == null || approval.contactGapCheckpoint == null) return;
  // Only the approval currently claimed on gap state may advance checkpoints. Orphaned
  // Slack Approves (left pending, then gap reset + re-queued) must not rewrite state.
  const state = await findContactGapStateByPendingApproval(approval.id);
  if (!state) return;

  await markContactGapSent({
    caseId: approval.caseId,
    phone: approval.phone,
    nextStepAfterSend: advanceContactGapStep(approval.contactGapStep),
    gapAnchorInteractionAt: state.gapAnchorInteractionAt,
    sentCheckpoint: approval.contactGapCheckpoint,
  });
}

/**
 * Reject/cancel ("no"): consume this checkpoint the same way a send would, so cron
 * will not re-queue the same day-N alert. Next queue waits at least another interval
 * (day 28 → day 56, etc.). Playlist cursor still advances.
 */
export async function finalizeContactGapAfterReject(approval: SmsPendingApproval) {
  if (approval.contactGapStep == null) return;
  // Ignore rejects for superseded / orphaned approvals — do not clear a newer pending claim.
  const state = await findContactGapStateByPendingApproval(approval.id);
  if (!state) return;

  const checkpoint = approval.contactGapCheckpoint ?? state.pendingCheckpoint;
  if (checkpoint == null) {
    await clearContactGapPending(approval.caseId, approval.phone);
    return;
  }

  await markContactGapSent({
    caseId: approval.caseId,
    phone: approval.phone,
    nextStepAfterSend: advanceContactGapStep(approval.contactGapStep),
    gapAnchorInteractionAt: state.gapAnchorInteractionAt,
    sentCheckpoint: checkpoint,
  });
}
