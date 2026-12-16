import { cleanCaseNumber } from "@/lib/csv/parse";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { normalizeSlackChannelId } from "@/lib/slack/client";

export type SlackBotPostKind = "completeness" | "freshness" | "legacy" | "settled_undisbursed";

export type SlackBotPostRow = {
  id: string;
  kind: SlackBotPostKind;
  caseId: string | null;
  caseNumber: string | null;
  channelId: string;
  messageTs: string;
  postedAt: string;
  deletedAt: string | null;
};

type DbRow = {
  id: string;
  kind: string;
  case_id: string | null;
  case_number: string | null;
  channel_id: string;
  message_ts: string;
  posted_at: string;
  deleted_at: string | null;
};

function rowToPost(row: DbRow): SlackBotPostRow {
  return {
    id: row.id,
    kind: row.kind as SlackBotPostKind,
    caseId: row.case_id,
    caseNumber: row.case_number,
    channelId: row.channel_id,
    messageTs: row.message_ts,
    postedAt: row.posted_at,
    deletedAt: row.deleted_at,
  };
}

/** Record a Case Tracker reminder post so cleanup can delete it by channel+ts later. */
export async function recordSlackBotPost(input: {
  kind: SlackBotPostKind;
  caseId?: string | null;
  caseNumber?: string | null;
  channelId: string;
  messageTs: string;
  postedAt?: string;
}) {
  const admin = createSupabaseAdminClient();
  const channelId = normalizeSlackChannelId(input.channelId);
  const messageTs = input.messageTs.trim();
  if (!admin || !channelId || !messageTs) return null;

  const { data, error } = await admin
    .from("slack_bot_posts")
    .upsert(
      {
        kind: input.kind,
        case_id: input.caseId ?? null,
        case_number: input.caseNumber ? cleanCaseNumber(input.caseNumber) : null,
        channel_id: channelId,
        message_ts: messageTs,
        posted_at: input.postedAt ?? new Date().toISOString(),
        deleted_at: null,
      },
      { onConflict: "channel_id,message_ts" },
    )
    .select("*")
    .maybeSingle();

  if (error) {
    console.warn("slack_bot_posts record failed", { channelId, messageTs, error: error.message });
    return null;
  }
  return data ? rowToPost(data as DbRow) : null;
}

export async function markSlackBotPostDeleted(channelId: string, messageTs: string) {
  const admin = createSupabaseAdminClient();
  const channel = normalizeSlackChannelId(channelId);
  const ts = messageTs.trim();
  if (!admin || !channel || !ts) return;

  await admin
    .from("slack_bot_posts")
    .update({ deleted_at: new Date().toISOString() })
    .eq("channel_id", channel)
    .eq("message_ts", ts)
    .is("deleted_at", null);
}

export async function listStaleSlackBotPosts(options?: {
  olderThanDays?: number;
  caseNumber?: string;
  limit?: number;
}): Promise<SlackBotPostRow[]> {
  const admin = createSupabaseAdminClient();
  if (!admin) return [];

  const olderThanDays = options?.olderThanDays ?? 21;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - olderThanDays);

  let query = admin
    .from("slack_bot_posts")
    .select("*")
    .is("deleted_at", null)
    .lt("posted_at", cutoff.toISOString())
    .order("posted_at", { ascending: true })
    .limit(options?.limit ?? 500);

  const caseNumber = options?.caseNumber?.trim();
  if (caseNumber) {
    query = query.eq("case_number", cleanCaseNumber(caseNumber));
  }

  const { data, error } = await query;
  if (error) {
    // Table may not exist yet before migration 105 is applied.
    console.warn("slack_bot_posts list failed", error.message);
    return [];
  }
  return ((data ?? []) as DbRow[]).map(rowToPost);
}
