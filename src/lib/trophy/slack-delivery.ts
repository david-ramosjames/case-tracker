import { getConfiguredSiteOrigin } from "@/lib/auth/redirect-url";
import { getSlackBotToken, isSlackEnabled } from "@/lib/slack/config";
import { lookupSlackUserIdByEmail, postSlackMessage } from "@/lib/slack/client";
import { trophyDb } from "./repository";
import { winKey } from "./showcase";
import { noticeGroups, TROPHY_CHANNEL, trophyPost, type Notice } from "./slack";
import type { Progress } from "./snapshots";
import { trophyStaff } from "./staff";
import { trophyRecipient } from "./slack-recipient";

export type SlackSettings = { enabled: boolean; generation: string };

export async function readSlackSettings(): Promise<SlackSettings | null> {
  const { data, error } = await trophyDb().from("trophy_slack_settings")
    .select("enabled,generation").eq("singleton", true).single();
  return error ? null : data;
}

// Never post from a local session or a preview connected to the same database.
export async function liveSlackGeneration() {
  if (process.env.VERCEL_ENV !== "production" || !isSlackEnabled()) return;
  const settings = await readSlackSettings().catch(() => null);
  return settings?.enabled ? settings.generation : undefined;
}

// Read-only check. Never fall back to a different channel or post a test.
async function channelStatus() {
  if (!isSlackEnabled()) return "missing_token";
  const response = await fetch("https://slack.com/api/conversations.info?channel=" + TROPHY_CHANNEL, {
    headers: { Authorization: "Bearer " + getSlackBotToken() }, cache: "no-store", signal: AbortSignal.timeout(6000),
  });
  const { ok, channel, error } = await response.json();
  if (!response.ok || !ok) return error === "missing_scope" ? "missing_scope" : "unavailable";
  if (channel?.id !== TROPHY_CHANNEL || channel.is_archived || channel.is_ext_shared) return "unavailable";
  if (!channel.is_member) return "not_in_channel";
  const scopes = response.headers.get("x-oauth-scopes");
  if (scopes && !scopes.split(",").some(s => s.trim() === "chat:write")) return "missing_write";
  return "ready";
}

export async function checkTrophyChannel() {
  return await channelStatus() === "ready";
}

// Check the actual production bot without revealing a token or contacting users.
// Recheck daily so missing directory links can be caught before Monday's batch.
export async function checkTrophyDelivery(week: string) {
  if (process.env.VERCEL_ENV !== "production") return;
  const db = trophyDb();
  const channel = await channelStatus().catch(() => "unavailable");
  const { data, error } = await db.from("trophy_weekly_snapshots")
    .select("snapshot").eq("week_start", week).maybeSingle();
  if (error || !data?.snapshot?.staff) return;
  const staff = await trophyStaff();
  const missing: string[] = [];
  const ids = Object.keys(data.snapshot.staff).filter(id => data.snapshot.staff[id].week.eligible !== false);
  for (const id of ids) {
    if (!await trophyRecipient(staff, id, lookupSlackUserIdByEmail)) missing.push(id);
  }
  const result = await db.from("trophy_slack_settings").update({
    delivery_check: { channel, checkedAt: new Date().toISOString(), eligible: ids.length, missing },
  }).eq("singleton", true);
  if (result.error) throw result.error;
}

export async function deliverTrophyPosts(room: Progress, generation: string, revision: string) {
  if (await liveSlackGeneration() !== generation) return;
  const db = trophyDb();
  const { data, error } = await db.from("trophy_slack_outbox").select("id,owner_key,win_key,attempts")
    .eq("generation", generation).eq("state", "pending").order("created_at");
  if (error) throw error;
  if (!data?.length) return;
  if (!await checkTrophyChannel()) throw new Error("Trophy channel unavailable");
  const staff = await trophyStaff();
  const origin = getConfiguredSiteOrigin() || "https://rjl-case-tracker.vercel.app";
  for (const [owner, notices] of noticeGroups(data as Notice[])) {
    // A newer publication will process pending rows against its own awards.
    const head = await db.from("trophy_progress").select("revision").eq("owner_key", "firm").single();
    if (head.data?.revision !== revision || await liveSlackGeneration() !== generation) return;
    const firm = owner === "firm";
    const person = room.personal.get(owner);
    const items = firm ? room.firm.firm : person?.personal ?? [];
    const claimable = new Map(items.map(item => [winKey(item), item]));
    const usable = notices.filter(n => claimable.has(n.win_key));
    const stale = notices.filter(n => !claimable.has(n.win_key));
    if (stale.length) await db.from("trophy_slack_outbox").update({ state: "skipped" })
      .eq("state", "pending").in("id", stale.map(n => n.id));
    if (!usable.length) continue;
    const slackId = firm ? undefined : await trophyRecipient(staff, owner, lookupSlackUserIdByEmail);
    if (!firm && (!person || !slackId)) {
      console.warn("Trophy Slack delivery waiting for a unique staff Slack ID.");
      continue;
    }
    // Only the invocation that reserved a row may send it. Never automatically
    // resend an ambiguous network outcome. The first request may have succeeded.
    const reserved = await db.from("trophy_slack_outbox").update({ state: "sending" })
      .eq("state", "pending").in("id", usable.map(n => n.id)).select("id");
    if (reserved.error) throw reserved.error;
    const ids = reserved.data.map(row => row.id as string);
    if (!ids.length) continue;
    const batch = usable.filter(n => ids.includes(n.id));
    const attempts = Math.max(...batch.map(n => n.attempts)) + 1;
    const payload = trophyPost(origin, batch.map(n => ({ id: n.id, item: claimable.get(n.win_key)! })),
      firm ? undefined : { person: person!.person, slackId: slackId! });
    if (await liveSlackGeneration() !== generation) return;
    let state = "failed";
    let ts: string | null = null;
    try {
      if (payload) {
        const result = await postSlackMessage(payload);
        ts = result?.ts ?? null;
        state = ts ? "sent" : "uncertain";
      }
    } catch (error) {
      const rejected = error instanceof Error && /^(ratelimited|channel_not_found|not_in_channel|invalid_auth|missing_scope) /.test(error.message);
      state = rejected ? (attempts < 3 ? "pending" : "failed") : "uncertain";
    }
    const saved = await db.from("trophy_slack_outbox").update({ state, slack_ts: ts, attempts })
      .in("id", ids).eq("state", "sending");
    if (saved.error) throw saved.error;
    if (state !== "sent") {
      console.warn("Trophy Slack delivery paused", state);
      return;
    }
  }
}
