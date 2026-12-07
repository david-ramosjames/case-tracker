import { getAppOriginForNotifications } from "@/lib/auth/redirect-url";
import { resolveChannelUserMentions } from "@/lib/slack/channel-topic";
import { loadPulseChannelContext, type PulseChannelMatch } from "@/lib/slack/channels";
import { caseNumberFromPulseChannelRef } from "@/lib/slack/pulse";
import {
  extractSlackMessageTextForParsing,
  fetchChannelHistory,
  fetchChannelTopic,
  postSlackMessage,
} from "@/lib/slack/client";
import { getDailyPulseChannelId, isSlackEnabled } from "@/lib/slack/config";
import {
  isIgnoredPulseChannelRef,
  isPulseStatusRecapMessage,
  normalizePulseChannelRef,
  normalizeSlackMessageMarkup,
  parseDailyPulseMessage,
  type ParsedPulseItem,
} from "@/lib/slack/pulse";
import {
  isStageConfirmationReaction,
  parseStageConfirmationText,
} from "@/lib/slack/stage-confirmation-parse";
import { buildStagePatchFromConfirmation, isPulseStageOwnedByDisbursingSheet, shouldSkipPulseSuggestion } from "@/lib/stage-triggers";
import { classifyStageSuggestionTiming } from "@/lib/stage-suggestion-timing";
import { getCaseById, updateTrackerEntry } from "@/lib/supabase/services";
import { findCaseByStageUpdateThread } from "@/lib/slack/channels";
import { getStageSlackOptions } from "@/lib/slack/enum-replies";
import {
  describePulseItemApply,
  type PulseFanOutResult,
  type PulseItemOutcome,
} from "@/lib/slack/pulse-outcomes";
import {
  applyConfirmedStage,
  createStageSuggestion,
  setStageSuggestionSourceUrl,
  dismissStageSuggestionById,
  findPulseLineSuggestion,
  findStageSuggestionByConfirmationThread,
  getCaseIdForSuggestion,
  getDailyPulseLastTs,
  getOpenStageSuggestionForCase,
  markStageSuggestionPosted,
  setDailyPulseLastTs,
  wasPulseItemHandled,
} from "@/lib/supabase/stage-suggestions";
import { type CaseStage } from "@/lib/types";
import { errorMessage } from "@/lib/utils";

function stageDisplay(stage: CaseStage) {
  const labels: Record<CaseStage, string> = {
    Onboarding: "Onboarding",
    Txt: "Treatment",
    Dmd: "Demand",
    Lit: "Litigation",
    Settled: "Settled",
    Disengaged: "Disengaged",
    Terminated: "Terminated",
    Referred: "Referred",
  };
  return labels[stage] ?? stage;
}

export function buildStageConfirmationMessage(input: {
  suggestedStage: CaseStage;
  confidence: string;
  appUrl: string;
  caseId: string;
  topicMentions?: string;
  markDisbursed?: boolean;
  discoveryResponses?: boolean;
  currentStage?: CaseStage;
}) {
  const stage = stageDisplay(input.suggestedStage);
  const confidence = input.confidence.toLowerCase();
  const lines: string[] = [];

  if (input.topicMentions) {
    lines.push(input.topicMentions);
  }

  lines.push("*Pending pulse update — the case tracker has not been changed yet.*");

  if (input.discoveryResponses) {
    lines.push(
      `Pulse suggests: *Discovery responses* (${confidence} confidence)`,
      "",
      "Reply in this thread with ✅ or `confirmed` to count Discovery Responses in Weekly Performance.",
      "Reply `no` or `dismiss` to ignore — no change will be made.",
      "This does not change case stage.",
    );
  } else {
    if (input.currentStage && input.currentStage !== input.suggestedStage) {
      lines.push(`Current tracker stage: *${stageDisplay(input.currentStage)}*`);
    }

    if (input.markDisbursed) {
      lines.push(
        `Pulse suggests: *${stage}* and *Disbursed: Yes* (${confidence} confidence)`,
        "",
        "Reply in this thread with ✅ or `confirmed` to apply this to the case tracker.",
        "Reply `no` or `dismiss` to ignore — no change will be made.",
      );
    } else {
      lines.push(
        `Pulse suggests: *${stage}* (${confidence} confidence)`,
        "",
        "Reply in this thread with ✅, `confirmed`, or the correct stage (e.g. `status: Litigation`) to apply.",
        "Reply `no` or `dismiss` to ignore — no change will be made.",
      );
    }

    lines.push(`Valid stages: ${getStageSlackOptions().map((option) => `\`${option}\``).join(" · ")}`);
  }

  lines.push(`<${input.appUrl}/cases/${input.caseId}|Open in Case Tracker>`);
  return lines.join("\n");
}

export async function postStageConfirmationForSuggestion(
  suggestionId: string,
  caseId: string,
  caseNumber: string,
  clientName: string,
  item: ParsedPulseItem,
  preferredChannelId?: string | null,
) {
  if (!isSlackEnabled()) return { posted: false as const, reason: "slack_disabled" };

  const channelId = preferredChannelId?.trim() || null;
  if (!channelId) return { posted: false as const, reason: "no_channel" };

  const appUrl = getAppOriginForNotifications() ?? "";
  const topic = await fetchChannelTopic(channelId);
  const record = await getCaseById(caseId);
  const topicMentions = await resolveChannelUserMentions({
    topic,
    attorneyEmail: record?.attorney.email,
    paralegalEmail: record?.paralegal.email,
    attorneyName: record?.attorney.name,
    paralegalName: record?.paralegal.name,
    attorneySlackUserId: record?.attorney.slackUserId,
    paralegalSlackUserId: record?.paralegal.slackUserId,
  });
  const text = buildStageConfirmationMessage({
    suggestedStage: item.suggestedStage ?? record?.tracker.caseStage ?? "Onboarding",
    confidence: item.confidence,
    appUrl,
    caseId,
    topicMentions,
    markDisbursed: item.pulseSignal === "disbursed",
    discoveryResponses: item.pulseSignal === "discovery_responses",
    currentStage: record?.tracker.caseStage,
  });

  const posted = await postSlackMessage({ channel: channelId, text });
  if (!posted?.ts) return { posted: false as const, reason: "post_failed" };

  await markStageSuggestionPosted(suggestionId, posted.ts);
  return { posted: true as const, threadTs: posted.ts, channelId };
}

export {
  describePulseItemApply,
  formatPulseFanOutResult,
  type PulseFanOutResult,
  type PulseItemOutcome,
} from "@/lib/slack/pulse-outcomes";

const PULSE_LOOKBACK_HOURS = 48;

export async function processDailyPulseRecap(options?: { force?: boolean; dryRun?: boolean }) {
  if (!isSlackEnabled()) {
    return { processed: 0, posted: 0, skipped: 0, itemOutcomes: [] as PulseItemOutcome[], reason: "slack_disabled" };
  }

  const pulseChannelId = await getDailyPulseChannelId();
  if (!pulseChannelId) {
    return { processed: 0, posted: 0, skipped: 0, itemOutcomes: [] as PulseItemOutcome[], reason: "no_pulse_channel" };
  }

  const lastTs = await getDailyPulseLastTs();
  const lookbackOldest = String(Math.floor(Date.now() / 1000) - PULSE_LOOKBACK_HOURS * 3600);
  const oldest = lookbackOldest;

  const pulseContext = await loadPulseChannelContext();

  let messages: Awaited<ReturnType<typeof fetchChannelHistory>>;
  try {
    messages = await fetchChannelHistory(pulseChannelId, { oldest, limit: 50 });
  } catch (error) {
    const detail = errorMessage(error);
    console.error("Daily pulse history fetch failed", detail);
    return { processed: 0, posted: 0, skipped: 0, itemOutcomes: [] as PulseItemOutcome[], reason: "pulse_history_failed", error: detail };
  }

  let processed = 0;
  let posted = 0;
  let skipped = 0;
  let messagesScanned = 0;
  let pulseMessagesFound = 0;
  let recapHeadersFound = 0;
  let newestTs = lastTs;
  const skipReasons: Partial<Record<PulseFanOutResult, number>> = {};
  const itemOutcomes: PulseItemOutcome[] = [];

  const channelIdToName = pulseContext.channelIdToName;

  for (const message of messages) {
    if (!message.ts) continue;
    messagesScanned += 1;

    const text = extractSlackMessageTextForParsing(message, channelIdToName);
    if (!text) continue;

    const normalizedText = normalizeSlackMessageMarkup(text);
    if (isPulseStatusRecapMessage(normalizedText)) recapHeadersFound += 1;

    const items = parseDailyPulseMessage(text);
    if (items.length === 0) continue;

    pulseMessagesFound += 1;
    if (!newestTs || Number(message.ts) > Number(newestTs)) {
      newestTs = message.ts;
    }
    processed += items.length;

    for (const item of items) {
      const match = resolvePulseChannelMatch(item, pulseContext);
      const record = match ? await getCaseById(match.caseId) : null;
      const result = await fanOutPulseItem(item, message.ts, pulseContext, match, record, {
        dryRun: options?.dryRun,
      });
      itemOutcomes.push({
        channelRef: item.channelRef,
        pulseLabel: item.pulseLabel,
        suggestedStage: item.suggestedStage,
        pulseSignal: item.pulseSignal,
        applyAs: describePulseItemApply(item),
        caseNumber: match?.caseNumber ?? caseNumberFromPulseChannelRef(item.channelRef),
        trackerStage: record?.tracker.caseStage ?? null,
        trackerDisbursed: record?.tracker.result.disbursedStatus ?? null,
        result,
      });
      if (result === "posted") posted += 1;
      else {
        skipped += 1;
        skipReasons[result] = (skipReasons[result] ?? 0) + 1;
      }
    }
  }

  if (!options?.dryRun && newestTs && newestTs !== lastTs) {
    await setDailyPulseLastTs(newestTs);
  }

  return {
    processed,
    posted,
    skipped,
    skipReasons,
    itemOutcomes,
    lastTs: newestTs,
    previousLastTs: lastTs,
    messagesScanned,
    pulseMessagesFound,
    recapHeadersFound,
    lookbackHours: PULSE_LOOKBACK_HOURS,
    forced: Boolean(options?.force),
    dryRun: Boolean(options?.dryRun),
  };
}

function resolvePulseChannelMatch(
  item: ParsedPulseItem,
  pulseContext: Awaited<ReturnType<typeof loadPulseChannelContext>>,
): PulseChannelMatch | null {
  const normalizedRef = normalizePulseChannelRef(item.channelRef);
  const direct = pulseContext.matchByChannelRef.get(normalizedRef);
  if (direct) return direct;

  const caseNumber = caseNumberFromPulseChannelRef(item.channelRef);
  if (caseNumber) {
    const byNumber = pulseContext.matchByCaseNumber.get(caseNumber);
    if (byNumber) return byNumber;

    for (const [channelRef, match] of pulseContext.matchByChannelRef) {
      if (caseNumberFromPulseChannelRef(channelRef) === caseNumber) {
        return match;
      }
    }
  }

  return null;
}

async function fanOutPulseItem(
  item: ParsedPulseItem,
  pulseMessageTs: string,
  pulseContext: Awaited<ReturnType<typeof loadPulseChannelContext>>,
  match: PulseChannelMatch | null = resolvePulseChannelMatch(item, pulseContext),
  record: Awaited<ReturnType<typeof getCaseById>> | null = null,
  options?: { dryRun?: boolean },
): Promise<PulseFanOutResult> {
  if (isIgnoredPulseChannelRef(item.channelRef)) return "skipped_ignored_channel";
  if (isPulseStageOwnedByDisbursingSheet(item)) return "skipped_sheet_sync_owned";

  if (!match) return "skipped_no_match";

  const resolvedRecord = record ?? (await getCaseById(match.caseId));
  if (!resolvedRecord) return "skipped_no_case";

  const skipReason = shouldSkipPulseSuggestion(resolvedRecord, item);
  if (skipReason === "sheet_sync_owned") return "skipped_sheet_sync_owned";
  if (skipReason === "inactive_tracker") return "skipped_inactive_tracker";
  if (skipReason === "already_at_stage") return "skipped_already_at_stage";
  if (skipReason === "stage_regression") return "skipped_stage_regression";
  if (skipReason === "already_applied") return "skipped_already_applied";

  const wantDiscovery = item.pulseSignal === "discovery_responses";
  let existingLine = await findPulseLineSuggestion(match.caseId, pulseMessageTs, item.channelRef);
  // Don't reuse a Litigation/Demand stage row for a Discovery deliverable (or vice versa) —
  // same Pulse message often lists both for one case.
  if (existingLine) {
    const existingIsDiscovery =
      existingLine.metadata?.performance_deliverable === "discovery_responses";
    if (existingIsDiscovery !== wantDiscovery) existingLine = null;
  }
  if (existingLine && item.sourceUrl && !existingLine.sourceUrl && !options?.dryRun) {
    await setStageSuggestionSourceUrl(existingLine, item.sourceUrl);
    existingLine.sourceUrl = item.sourceUrl;
  }
  if (existingLine?.confirmationPostedAt) return "skipped_already_posted";
  const storeStage = item.suggestedStage ?? resolvedRecord.tracker.caseStage;
  // Discovery uses the case's current stage as a storage placeholder — only skip when a
  // prior Discovery row for this pulse message was already confirmed/dismissed.
  if (wantDiscovery) {
    if (
      existingLine &&
      (existingLine.confirmedAt || existingLine.dismissedAt) &&
      existingLine.metadata?.performance_deliverable === "discovery_responses"
    ) {
      return "skipped_handled";
    }
  } else if (await wasPulseItemHandled(match.caseId, pulseMessageTs, storeStage)) {
    return "skipped_handled";
  }

  const existing =
    existingLine ??
    (item.suggestedStage
      ? await getOpenStageSuggestionForCase(match.caseId, item.suggestedStage)
      : null);
  if (existing?.confirmationPostedAt) return "skipped_already_posted";

  if (options?.dryRun) {
    return "posted";
  }

  const suggestion =
    existing ??
    (await createStageSuggestion({
      caseId: match.caseId,
      trackerEntryId: resolvedRecord.tracker.id,
      source: "pulse",
      suggestedStage: storeStage,
      confidence: item.confidence,
      excerpt: item.excerpt || item.reason,
      metadata: {
        pulse_message_ts: pulseMessageTs,
        channel_ref: normalizePulseChannelRef(item.channelRef),
        reason: item.reason,
        pulse_label: item.pulseLabel,
        timing: classifyStageSuggestionTiming({
          excerpt: item.excerpt || item.reason,
          confidence: item.confidence,
          metadata: { pulse_label: item.pulseLabel, reason: item.reason },
        }),
        ...(item.sourceUrl ? { source_url: item.sourceUrl } : {}),
        ...(item.pulseSignal === "disbursed" ? { mark_disbursed: true } : {}),
        ...(item.pulseSignal === "discovery_responses"
          ? { performance_deliverable: "discovery_responses" }
          : {}),
      },
      slackChannelId: match.slackChannelId,
    }));

  if (existing && item.sourceUrl && !existing.sourceUrl) {
    await setStageSuggestionSourceUrl(existing, item.sourceUrl);
  }

  // Post Slack confirmation only — tracker updates happen in applyConfirmedStage after ✅ / confirmed.
  const postResult = await postStageConfirmationForSuggestion(
    suggestion.id,
    match.caseId,
    resolvedRecord.shared.caseNumber,
    resolvedRecord.shared.clientName,
    item,
    match.slackChannelId,
  );

  if (!postResult.posted) {
    return postResult.reason === "no_channel" ? "skipped_no_channel" : "skipped_post_failed";
  }

  return "posted";
}

export async function handleStageUpdateNotificationReply(threadTs: string, text: string, actorName = "Slack") {
  const mapping = await findCaseByStageUpdateThread(threadTs);
  if (!mapping?.caseId) return { handled: false as const, reason: "not_stage_update_thread" };

  const record = await getCaseById(mapping.caseId);
  if (!record) return { handled: false as const, reason: "case_not_found" };

  const parsed = parseStageConfirmationText(text, record.tracker.caseStage);
  if (!parsed) return { handled: false as const, reason: "unrecognized_reply" };

  if (parsed.kind === "dismiss") {
    return { handled: true as const, action: "dismissed" as const };
  }

  if (parsed.kind === "invalid_stage") {
    return { handled: true as const, action: "invalid" as const, message: parsed.message };
  }

  const stage = parsed.kind === "explicit_stage" ? parsed.stage : record.tracker.caseStage;
  if (stage === record.tracker.caseStage) {
    return { handled: true as const, action: "unchanged" as const, stage };
  }

  const patch = buildStagePatchFromConfirmation(record, stage);
  await updateTrackerEntry(mapping.caseId, patch, {
    actor: { userName: actorName },
    markReviewed: true,
    changeInput: patch,
  });

  return { handled: true as const, action: "confirmed" as const, stage };
}

export async function handleStageConfirmationReply(threadTs: string, text: string, actorName = "Slack") {
  const suggestion = await findStageSuggestionByConfirmationThread(threadTs);
  if (!suggestion) return { handled: false as const, reason: "no_pending_suggestion" };
  if (suggestion.source === "pulse" && !suggestion.confirmationPostedAt) {
    return { handled: false as const, reason: "pulse_confirmation_not_posted" };
  }

  const parsed = parseStageConfirmationText(text, suggestion.suggestedStage);
  if (!parsed) return { handled: false as const, reason: "unrecognized_reply" };

  if (parsed.kind === "dismiss") {
    await dismissStageSuggestionById(suggestion.id, actorName);
    return { handled: true as const, action: "dismissed" as const };
  }

  if (parsed.kind === "invalid_stage") {
    return { handled: true as const, action: "invalid" as const, message: parsed.message };
  }

  const stage = parsed.kind === "explicit_stage" ? parsed.stage : suggestion.suggestedStage;
  const caseId = await getCaseIdForSuggestion(suggestion.id);
  if (!caseId) return { handled: false as const, reason: "case_not_found" };

  const result = await applyConfirmedStage(caseId, stage, suggestion, actorName);
  return { handled: true as const, action: "confirmed" as const, stage: result.stage };
}

export async function handleStageConfirmationReaction(threadTs: string, reaction: string, actorName = "Slack") {
  if (!isStageConfirmationReaction(reaction)) return { handled: false as const, reason: "not_confirm_reaction" };

  const suggestion = await findStageSuggestionByConfirmationThread(threadTs);
  if (!suggestion) return { handled: false as const, reason: "no_pending_suggestion" };
  if (suggestion.source === "pulse" && !suggestion.confirmationPostedAt) {
    return { handled: false as const, reason: "pulse_confirmation_not_posted" };
  }

  const caseId = await getCaseIdForSuggestion(suggestion.id);
  if (!caseId) return { handled: false as const, reason: "case_not_found" };

  const result = await applyConfirmedStage(caseId, suggestion.suggestedStage, suggestion, actorName);
  return { handled: true as const, action: "confirmed" as const, stage: result.stage };
}

export async function processManualPulseText(text: string, pulseMessageTs = String(Date.now())) {
  const items = parseDailyPulseMessage(text);
  let posted = 0;
  let skipped = 0;
  for (const item of items) {
    const pulseContext = await loadPulseChannelContext();
    const result = await fanOutPulseItem(item, pulseMessageTs, pulseContext);
    if (result === "posted") posted += 1;
    else skipped += 1;
  }
  return { processed: items.length, posted, skipped };
}
