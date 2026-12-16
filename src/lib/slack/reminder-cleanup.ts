import { cleanCaseNumber } from "@/lib/csv/parse";
import { listStaleSlackBotPosts, markSlackBotPostDeleted } from "@/lib/slack/bot-posts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  deleteSlackMessage,
  fetchChannelHistory,
  fetchChannelHistorySince,
  getSlackBotUserId,
  normalizeSlackChannelId,
  type SlackHistoryMessage,
} from "@/lib/slack/client";
import { isSlackEnabled } from "@/lib/slack/config";
import { loadSlackChannelMapByCaseNumber } from "@/lib/slack/channels";

/** Normalize completeness empty-field labels for same-ask comparison. */
export function normalizeMissingFieldsAsk(labels: string[]) {
  return [...labels]
    .map((label) => label.replace(/\*/g, "").trim().toLowerCase())
    .filter(Boolean)
    .sort()
    .join("|");
}

/** Extract the Empty fields still needed list from a Case Tracker completeness post. */
export function extractEmptyFieldsAsk(text: string): string | null {
  const match = text.match(/Empty fields still needed:\s*\*?([^*\n]+?)\*?(?:\n|$)/i);
  if (!match?.[1]) return null;
  const labels = match[1]
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (labels.length === 0) return null;
  return normalizeMissingFieldsAsk(labels);
}

/**
 * Posts that must never be deleted by cleanup / same-ask replace:
 * SMS approvals + follow-ups, topic changes, stage updates, pulse confirmations,
 * comments/notes, Sources & Lit updates, and ops/admin summaries.
 */
export function isProtectedSlackBotPost(text: string) {
  const value = text.toLowerCase();
  return (
    // SMS approvals + in-thread follow-ups
    value.includes("pending client sms") ||
    value.includes("client sms sent via quo") ||
    value.includes("could not send client sms") ||
    // Topic-change replies
    value.includes("case tracker updated from channel topic") ||
    value.includes("could not fully apply this topic change") ||
    (value.includes("not allowed:") && value.includes("topic")) ||
    value.includes("structured topic") ||
    value.includes("update the channel topic") ||
    // Stage updated notices
    value.includes("case stage updated to") ||
    // Daily pulse stage confirmations
    value.includes("pending pulse update") ||
    value.includes("pulse suggests:") ||
    // Comments / notes
    value.includes("*manager note*") ||
    value.includes("*attorney update*") ||
    value.includes("*risk flag*") ||
    /\*comment\*\s+on /i.test(text) ||
    // Sources & Litigation Detail saves
    value.includes("sources & litigation detail updated") ||
    value.includes("sources and litigation detail updated") ||
    // Ops / admin (cron, saturday jobs)
    value.includes("saturday evidence enrichment") ||
    value.includes("missing-field notices:") ||
    value.includes("field reminders:") ||
    value.includes("reminder cleanup:") ||
    value.includes("daily cron") ||
    value.includes("settlement sync:")
  );
}

/** Completeness ask posts (missing-fields notices). */
export function isCompletenessAskPost(text: string) {
  if (!text.includes("Case Tracker Score:")) return false;
  // Current wording + older "Still need(ed):" lines that shipped without "Empty fields".
  return (
    /Empty fields still needed:/i.test(text) ||
    (/(?:^|\n)Still needs?:\s*/i.test(text) && /Reply in this thread with updates/i.test(text))
  );
}

/** Freshness / 90-day field reminder posts. */
export function isFreshnessReminderPost(text: string) {
  if (isProtectedSlackBotPost(text)) return false;
  if (isCompletenessAskPost(text)) return false;
  const hasScore = text.includes("Case Tracker Score:");
  const hasFreshnessCue =
    /Still needs?:/i.test(text) ||
    /Due for review today:/i.test(text) ||
    /React ✅ or reply/i.test(text) ||
    /React :white_check_mark: or reply/i.test(text) ||
    /reply `confirmed`/i.test(text) ||
    /reply \`confirmed\`/i.test(text);
  return hasFreshnessCue && (hasScore || text.includes("Open in Case Tracker"));
}

/** Legacy bundled reminder (`*Case tracker update needed*`) — eligible for 21-day cleanup only. */
export function isLegacyCaseTrackerUpdateNeededPost(text: string) {
  if (isProtectedSlackBotPost(text)) return false;
  return /\*?Case tracker update needed\*?/i.test(text);
}

/** Settled — not yet disbursed progress posts. */
export function isSettledUndisbursedPost(text: string) {
  if (isProtectedSlackBotPost(text)) return false;
  return /Settled\s*[—–-]\s*not yet disbursed/i.test(text);
}

/**
 * Fingerprint of disbursement progress bullets so we only delete an exact repeat
 * (same Release/Reductions/Check/Closing/Disbursed/Plan/quarter/status).
 */
export function settledUndisbursedFingerprint(text: string): string | null {
  if (!isSettledUndisbursedPost(text)) return null;
  const bullets = [...text.matchAll(/•\s*\*([^*]+):\*\s*([^\n]+)/g)].map(
    (match) => `${match[1]!.trim().toLowerCase()}:${match[2]!.trim().toLowerCase()}`,
  );
  if (bullets.length === 0) return null;
  return bullets.join("|");
}

/** Targets for the 21-day stale cleanup job. */
export function isStaleCleanupTargetPost(text: string) {
  if (!text.trim() || isProtectedSlackBotPost(text)) return false;
  return (
    isCompletenessAskPost(text) ||
    isFreshnessReminderPost(text) ||
    isLegacyCaseTrackerUpdateNeededPost(text)
  );
}

/** @deprecated Prefer isStaleCleanupTargetPost — kept for older imports/tests. */
export function isCompletenessOrFreshnessPost(text: string) {
  if (!text.trim() || isProtectedSlackBotPost(text)) return false;
  return isCompletenessAskPost(text) || isFreshnessReminderPost(text);
}

function messageText(message: SlackHistoryMessage) {
  return (message.text ?? "").trim();
}

function isBotMessage(message: SlackHistoryMessage, botUserId: string | null) {
  if (message.subtype === "bot_message") return true;
  if (message.bot_id) return true;
  if (botUserId && message.user === botUserId) return true;
  return false;
}

async function clearReminderThreadIfMatches(threadTs: string) {
  const admin = createSupabaseAdminClient();
  if (!admin) return;
  await admin
    .from("case_tracker_entries")
    .update({ slack_reminder_thread_ts: null })
    .eq("slack_reminder_thread_ts", threadTs);
}

/**
 * Before posting a new completeness ask, delete prior bot posts in the channel
 * that request the exact same empty-fields list.
 */
export async function deleteSameAskMissingFieldPosts(input: {
  channelId: string;
  missingFields: string[];
  dryRun?: boolean;
}) {
  if (!isSlackEnabled()) return { deleted: 0, matched: 0 };
  const channel = normalizeSlackChannelId(input.channelId);
  if (!channel) return { deleted: 0, matched: 0 };

  const askKey = normalizeMissingFieldsAsk(input.missingFields);
  if (!askKey) return { deleted: 0, matched: 0 };

  const botUserId = await getSlackBotUserId();
  const history = await fetchChannelHistory(channel, { limit: 100 });
  let matched = 0;
  let deleted = 0;

  for (const message of history) {
    if (!message.ts || !isBotMessage(message, botUserId)) continue;
    const text = messageText(message);
    if (!isCompletenessAskPost(text) || isProtectedSlackBotPost(text)) continue;
    if (extractEmptyFieldsAsk(text) !== askKey) continue;
    matched += 1;
    if (input.dryRun) continue;
    const ok = await deleteSlackMessage({ channel, ts: message.ts });
    if (ok) {
      deleted += 1;
      await clearReminderThreadIfMatches(message.ts);
      await markSlackBotPostDeleted(channel, message.ts);
    }
  }

  return { deleted, matched };
}

/**
 * Before posting a new settled-undisbursed progress notice, delete prior bot posts
 * in the channel with the exact same progress fingerprint.
 */
export async function deleteSameAskSettledUndisbursedPosts(input: {
  channelId: string;
  messageText: string;
  dryRun?: boolean;
}) {
  if (!isSlackEnabled()) return { deleted: 0, matched: 0 };
  const channel = normalizeSlackChannelId(input.channelId);
  if (!channel) return { deleted: 0, matched: 0 };

  const askKey = settledUndisbursedFingerprint(input.messageText);
  if (!askKey) return { deleted: 0, matched: 0 };

  const botUserId = await getSlackBotUserId();
  const history = await fetchChannelHistory(channel, { limit: 100 });
  let matched = 0;
  let deleted = 0;

  for (const message of history) {
    if (!message.ts || !isBotMessage(message, botUserId)) continue;
    const text = messageText(message);
    if (!isSettledUndisbursedPost(text) || isProtectedSlackBotPost(text)) continue;
    if (settledUndisbursedFingerprint(text) !== askKey) continue;
    matched += 1;
    if (input.dryRun) continue;
    const ok = await deleteSlackMessage({ channel, ts: message.ts });
    if (ok) {
      deleted += 1;
      await markSlackBotPostDeleted(channel, message.ts);
    }
  }

  return { deleted, matched };
}

/** Delete a specific prior field-reminder Slack message when replacing it. */
export async function deletePriorFieldReminderMessage(input: {
  channelId: string;
  threadTs: string | null | undefined;
  dryRun?: boolean;
}) {
  const ts = input.threadTs?.trim();
  if (!ts || !isSlackEnabled()) return false;
  const channel = normalizeSlackChannelId(input.channelId);
  if (!channel) return false;
  if (input.dryRun) return true;
  const ok = await deleteSlackMessage({ channel, ts });
  if (ok) await markSlackBotPostDeleted(channel, ts);
  return ok;
}

export type ReminderCleanupResult = {
  channelsScanned: number;
  candidates: number;
  deleted: number;
  failed: number;
  /** Deletes from stored Case Tracker post ledger (preferred path). */
  ledgerDeleted: number;
  /** Deletes found via optional channel-history backfill. */
  historyDeleted: number;
  /** Channels skipped because the bot is not a member (usually private). */
  skippedNotInChannel: number;
  dryRun: boolean;
  /** True when time/delete budget or rate limits stopped the sweep early. */
  partial: boolean;
  /** Next channel index to resume from (0 when a full pass finished). */
  cursor: number;
  totalChannels: number;
  resumedFrom: number;
  historyBackfill: boolean;
  stopReason?: "complete" | "time_budget" | "delete_budget" | "rate_limited" | "max_channels";
};

const CLEANUP_CURSOR_SETTINGS_KEY = "slack_reminder_cleanup_cursor";

type CleanupCursorState = {
  cursor: number;
  updatedAt: string;
};

function isRateLimitedError(error: unknown) {
  return /ratelimited/i.test(error instanceof Error ? error.message : String(error ?? ""));
}

function isNotInChannelError(error: unknown) {
  return /not_in_channel/i.test(error instanceof Error ? error.message : String(error ?? ""));
}

async function loadCleanupCursor(): Promise<number> {
  const admin = createSupabaseAdminClient();
  if (!admin) return 0;
  const { data } = await admin
    .from("case_tracker_settings")
    .select("value")
    .eq("key", CLEANUP_CURSOR_SETTINGS_KEY)
    .maybeSingle();
  const value = data?.value as CleanupCursorState | null;
  const cursor = typeof value?.cursor === "number" && Number.isFinite(value.cursor) ? value.cursor : 0;
  return Math.max(0, Math.floor(cursor));
}

async function saveCleanupCursor(cursor: number) {
  const admin = createSupabaseAdminClient();
  if (!admin) return;
  const payload: CleanupCursorState = {
    cursor: Math.max(0, Math.floor(cursor)),
    updatedAt: new Date().toISOString(),
  };
  await admin.from("case_tracker_settings").upsert(
    {
      key: CLEANUP_CURSOR_SETTINGS_KEY,
      value: payload,
      description: "Resume offset for Slack stale reminder cleanup across evening cron passes.",
    },
    { onConflict: "key" },
  );
}

/**
 * Delete Case Tracker completeness/freshness/legacy reminder posts older than `olderThanDays`.
 *
 * Preferred path: delete by stored channel+ts from `slack_bot_posts` (no history scan).
 * Optional `historyBackfill` still pages channel history for pre-ledger orphans
 * (defaults on for single-case manual runs, off for the evening cron).
 */
export async function cleanupStaleCompletenessFreshnessPosts(options?: {
  olderThanDays?: number;
  /** Only used when historyBackfill is on. */
  lookbackDays?: number;
  dryRun?: boolean;
  maxChannels?: number;
  maxMessagesPerChannel?: number;
  /** Soft stop before Vercel kills the function (default 10 minutes). */
  maxMs?: number;
  /** Cap deletes per pass so history scanning still progresses. */
  maxDeletes?: number;
  /** Override resume cursor (tests / manual). */
  startCursor?: number;
  persistCursor?: boolean;
  /** Limit sweep to one case channel (manual Settings / ops). */
  caseNumber?: string;
  /**
   * Scan channel history for orphan Case Tracker posts not in the ledger.
   * Default: true for single-case runs, false for the global cron.
   */
  historyBackfill?: boolean;
}): Promise<ReminderCleanupResult> {
  const olderThanDays = options?.olderThanDays ?? 21;
  const lookbackDays = Math.max(olderThanDays + 1, options?.lookbackDays ?? 400);
  const dryRun = Boolean(options?.dryRun);
  const caseNumberFilter = options?.caseNumber?.trim()
    ? cleanCaseNumber(options.caseNumber)
    : null;
  const historyBackfill = options?.historyBackfill ?? Boolean(caseNumberFilter);
  // Single-case runs should not move the global evening cursor.
  const persistCursor =
    options?.persistCursor ?? (!dryRun && !caseNumberFilter && historyBackfill);
  const maxMs = options?.maxMs ?? 600_000;
  const maxDeletes = options?.maxDeletes ?? 120;
  const deadline = Date.now() + maxMs;

  const result: ReminderCleanupResult = {
    channelsScanned: 0,
    candidates: 0,
    deleted: 0,
    failed: 0,
    ledgerDeleted: 0,
    historyDeleted: 0,
    skippedNotInChannel: 0,
    dryRun,
    partial: false,
    cursor: 0,
    totalChannels: 0,
    resumedFrom: 0,
    historyBackfill,
    stopReason: "complete",
  };

  if (!isSlackEnabled()) return result;

  // 1) Preferred: delete exact Case Tracker posts we recorded when sending.
  const ledgerPosts = await listStaleSlackBotPosts({
    olderThanDays,
    caseNumber: caseNumberFilter ?? undefined,
    limit: maxDeletes,
  });
  result.candidates += ledgerPosts.length;

  for (const post of ledgerPosts) {
    if (Date.now() >= deadline) {
      result.partial = true;
      result.stopReason = "time_budget";
      break;
    }
    if (!dryRun && result.deleted >= maxDeletes) {
      result.partial = true;
      result.stopReason = "delete_budget";
      break;
    }
    if (dryRun) continue;

    const ok = await deleteSlackMessage({
      channel: post.channelId,
      ts: post.messageTs,
      pace: "bulk",
    });
    if (ok) {
      result.deleted += 1;
      result.ledgerDeleted += 1;
      await markSlackBotPostDeleted(post.channelId, post.messageTs);
      await clearReminderThreadIfMatches(post.messageTs);
    } else {
      result.failed += 1;
    }
  }

  if (!historyBackfill || result.stopReason === "time_budget" || result.stopReason === "delete_budget") {
    return result;
  }

  // 2) Optional backfill for posts made before the ledger existed.
  const botUserId = await getSlackBotUserId();
  const channelMap = await loadSlackChannelMapByCaseNumber();
  const channelIds = [
    ...new Set(
      [...channelMap.entries()]
        .filter(([caseNumber]) => !caseNumberFilter || caseNumber === caseNumberFilter)
        .map(([, row]) => normalizeSlackChannelId(row.slackChannelId ?? ""))
        .filter((id): id is string => Boolean(id)),
    ),
  ].sort();

  result.totalChannels = channelIds.length;
  const resumedFrom = caseNumberFilter
    ? 0
    : options?.startCursor != null
      ? Math.max(0, Math.floor(options.startCursor))
      : await loadCleanupCursor();
  const startIndex = resumedFrom >= channelIds.length ? 0 : resumedFrom;
  result.resumedFrom = startIndex;

  const nowSec = Math.floor(Date.now() / 1000);
  const latestExclusive = String(nowSec - olderThanDays * 24 * 60 * 60);
  const oldestInclusive = String(nowSec - lookbackDays * 24 * 60 * 60);
  const maxChannels = options?.maxChannels ?? channelIds.length;
  const maxMessagesPerChannel = options?.maxMessagesPerChannel ?? 250;

  let index = startIndex;
  let scannedThisPass = 0;

  while (index < channelIds.length && scannedThisPass < maxChannels) {
    if (Date.now() >= deadline) {
      result.partial = true;
      result.stopReason = "time_budget";
      break;
    }
    if (!dryRun && result.deleted >= maxDeletes) {
      result.partial = true;
      result.stopReason = "delete_budget";
      break;
    }

    const channelId = channelIds[index]!;
    index += 1;
    scannedThisPass += 1;
    result.channelsScanned += 1;

    let history: SlackHistoryMessage[] = [];
    try {
      history = await fetchChannelHistorySince(channelId, {
        oldest: oldestInclusive,
        latest: latestExclusive,
        maxMessages: maxMessagesPerChannel,
        maxRetries: 1,
        joinIfNeeded: false,
      });
    } catch (error) {
      if (isRateLimitedError(error)) {
        console.warn("Slack reminder cleanup: rate limited; pausing", { channelId, index });
        index -= 1;
        result.channelsScanned -= 1;
        result.partial = true;
        result.stopReason = "rate_limited";
        break;
      }
      if (isNotInChannelError(error)) {
        result.skippedNotInChannel += 1;
        continue;
      }
      console.warn("Slack reminder cleanup: history failed", { channelId, error });
      continue;
    }

    for (const message of history) {
      if (Date.now() >= deadline) {
        result.partial = true;
        result.stopReason = "time_budget";
        break;
      }
      if (!dryRun && result.deleted >= maxDeletes) {
        result.partial = true;
        result.stopReason = "delete_budget";
        break;
      }
      if (!message.ts || !isBotMessage(message, botUserId)) continue;
      if (Number(message.ts) >= Number(latestExclusive)) continue;
      const text = messageText(message);
      if (!isStaleCleanupTargetPost(text)) continue;

      result.candidates += 1;
      if (dryRun) continue;

      const ok = await deleteSlackMessage({ channel: channelId, ts: message.ts, pace: "bulk" });
      if (ok) {
        result.deleted += 1;
        result.historyDeleted += 1;
        await clearReminderThreadIfMatches(message.ts);
        await markSlackBotPostDeleted(channelId, message.ts);
      } else {
        result.failed += 1;
      }
    }

    if (result.stopReason === "time_budget" || result.stopReason === "delete_budget") break;
  }

  if (scannedThisPass >= maxChannels && index < channelIds.length && !result.partial) {
    result.partial = true;
    result.stopReason = "max_channels";
  }

  if (!result.partial && index >= channelIds.length) {
    result.cursor = 0;
    result.stopReason = "complete";
  } else {
    result.cursor = index >= channelIds.length ? 0 : index;
    if (!result.partial) result.partial = result.cursor > 0;
  }

  if (persistCursor) {
    await saveCleanupCursor(result.cursor);
  }

  return result;
}
