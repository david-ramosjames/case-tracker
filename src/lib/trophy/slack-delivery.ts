import { getConfiguredSiteOrigin } from "@/lib/auth/redirect-url";
import { getSlackBotToken, isSlackEnabled } from "@/lib/slack/config";
import { lookupSlackUserIdByEmail, postSlackMessage } from "@/lib/slack/client";
import { trophyDb } from "./repository";
import { pages } from "./paging";
import { winKey } from "./showcase";
import { noticeGroups, noticePoints, TROPHY_CHANNEL, trophyPost, type Notice } from "./slack";
import type { Progress } from "./snapshots";
import { trophyStaff } from "./staff";
import { trophyRecipient } from "./slack-recipient";

export type SlackSettings = { enabled: boolean; generation: string };

async function readSlackSettings(): Promise<SlackSettings | null> {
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
async function channelInfo(): Promise<{ status: string; name?: string }> {
  if (!isSlackEnabled()) return { status: "missing_token" };
  const response = await fetch("https://slack.com/api/conversations.info?channel=" + TROPHY_CHANNEL, {
    headers: { Authorization: "Bearer " + getSlackBotToken() }, cache: "no-store", signal: AbortSignal.timeout(6000),
  });
  const { ok, channel, error } = await response.json();
  if (!response.ok || !ok) return { status: error === "missing_scope" ? "missing_scope" : "unavailable" };
  if (channel?.id !== TROPHY_CHANNEL || channel.is_archived || channel.is_ext_shared) return { status: "unavailable" };
  if (!channel.is_member) return { status: "not_in_channel" };
  const scopes = response.headers.get("x-oauth-scopes");
  if (scopes && !scopes.split(",").some(s => s.trim() === "chat:write")) return { status: "missing_write" };
  return { status: "ready", name: channel.name };
}

export async function adminSlackSettings() {
  const [settings, name] = await Promise.all([
    readSlackSettings(), channelInfo().then(info => info.name).catch(() => undefined),
  ]);
  return settings && { ...settings, channelName: name };
}

export async function checkTrophyChannel() {
  return (await channelInfo()).status === "ready";
}

// Check the actual production bot without revealing a token or contacting users.
// Recheck daily so missing directory links can be caught before Monday's batch.
export async function checkTrophyDelivery(week: string) {
  if (process.env.VERCEL_ENV !== "production") return;
  const db = trophyDb();
  const channel = await channelInfo().then(info => info.status).catch(() => "unavailable");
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
  const { data, error } = await db.from("trophy_slack_outbox").select("id,owner_key,win_key,attempts,created_at")
    .eq("generation", generation).eq("state", "pending").order("created_at");
  if (error) throw error;
  if (!data?.length) return;
  if (!await checkTrophyChannel()) throw new Error("Trophy channel unavailable");
  // Read only the committed credits for pending personal notifications.
  // A failed lookup leaves the outbox pending for the next delivery attempt.
  const pending = data as Notice[];
  const times = [...new Set(pending.filter(n => n.owner_key !== "firm").map(n => n.created_at))];
  const points = noticePoints(pending, times.length ? await pages((from, to) => db.from("trophy_reward_journal")
    .select("owner_key,occurred_at,points_delta,win_key:after_entry->>win_key")
    .eq("entry_type", "points").gt("points_delta", 0).in("occurred_at", times)
    .order("id").range(from, to)) : []);
  const staff = await trophyStaff();
  const origin = getConfiguredSiteOrigin() || "https://rjl-case-tracker.vercel.app";
  for (const [owner, notices] of noticeGroups(pending)) {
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
    const payload = trophyPost(origin, batch.map(n => ({ id: n.id, item: claimable.get(n.win_key)!, points: points.get(n.id) })),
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
