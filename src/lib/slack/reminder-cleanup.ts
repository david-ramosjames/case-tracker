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

const THIRTY_DAYS_SEC = 30 * 24 * 60 * 60;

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

/** SMS approvals + topic-change replies — never delete these. */
export function isProtectedSlackBotPost(text: string) {
  const value = text.toLowerCase();
  return (
    value.includes("pending client sms") ||
    value.includes("case tracker updated from channel topic") ||
    value.includes("could not fully apply this topic change") ||
    (value.includes("not allowed:") && value.includes("topic")) ||
    value.includes("structured topic") ||
    value.includes("update the channel topic")
  );
}

/** Completeness ask posts (missing-fields notices). */
export function isCompletenessAskPost(text: string) {
  return text.includes("Case Tracker Score:") && /Empty fields still needed:/i.test(text);
}

/** Freshness / 90-day field reminder posts. */
export function isFreshnessReminderPost(text: string) {
  if (isProtectedSlackBotPost(text)) return false;
  if (isCompletenessAskPost(text)) return false;
  const hasScore = text.includes("Case Tracker Score:");
  const hasFreshnessCue =
    /Still needed:/i.test(text) ||
    /Due for review today:/i.test(text) ||
    /React ✅ or reply/i.test(text) ||
    /React :white_check_mark: or reply/i.test(text) ||
    /reply `confirmed`/i.test(text) ||
    /reply \`confirmed\`/i.test(text);
  return hasFreshnessCue && (hasScore || text.includes("Open in Case Tracker"));
}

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
  return deleteSlackMessage({ channel, ts });
}

export type ReminderCleanupResult = {
  channelsScanned: number;
  candidates: number;
  deleted: number;
  failed: number;
  dryRun: boolean;
};

/**
 * Delete Case Tracker completeness/freshness bot posts older than `olderThanDays`.
 * Skips SMS approval and topic-change messages.
 */
export async function cleanupStaleCompletenessFreshnessPosts(options?: {
  olderThanDays?: number;
  dryRun?: boolean;
  maxChannels?: number;
  maxMessagesPerChannel?: number;
}): Promise<ReminderCleanupResult> {
  const olderThanDays = options?.olderThanDays ?? 30;
  const dryRun = Boolean(options?.dryRun);
  const result: ReminderCleanupResult = {
    channelsScanned: 0,
    candidates: 0,
    deleted: 0,
    failed: 0,
    dryRun,
  };

  if (!isSlackEnabled()) return result;

  const botUserId = await getSlackBotUserId();
  const channelMap = await loadSlackChannelMapByCaseNumber();
  const channelIds = [
    ...new Set(
      [...channelMap.values()]
        .map((row) => normalizeSlackChannelId(row.slackChannelId))
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  const latestExclusive = String(Math.floor(Date.now() / 1000) - olderThanDays * 24 * 60 * 60);
  const maxChannels = options?.maxChannels ?? channelIds.length;
  const maxMessagesPerChannel = options?.maxMessagesPerChannel ?? 200;

  for (const channelId of channelIds.slice(0, maxChannels)) {
    result.channelsScanned += 1;
    let history: SlackHistoryMessage[] = [];
    try {
      history = await fetchChannelHistorySince(channelId, {
        latest: latestExclusive,
        maxMessages: maxMessagesPerChannel,
      });
    } catch (error) {
      console.warn("Slack reminder cleanup: history failed", { channelId, error });
      continue;
    }

    for (const message of history) {
      if (!message.ts || !isBotMessage(message, botUserId)) continue;
      // Double-check age from ts (conversations.history latest is exclusive).
      if (Number(message.ts) >= Number(latestExclusive)) continue;
      const text = messageText(message);
      if (!isCompletenessOrFreshnessPost(text)) continue;

      result.candidates += 1;
      if (dryRun) continue;

      const ok = await deleteSlackMessage({ channel: channelId, ts: message.ts });
      if (ok) {
        result.deleted += 1;
        await clearReminderThreadIfMatches(message.ts);
      } else {
        result.failed += 1;
      }
    }
  }

  return result;
}
