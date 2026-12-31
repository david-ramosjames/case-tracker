import { NextResponse } from "next/server";
import { trophyViewer } from "@/lib/trophy/terms-access";
import { canControlTrophySlack } from "@/lib/trophy/access";
import { trophyDb } from "@/lib/trophy/repository";
import { checkTrophyChannel } from "@/lib/trophy/slack-delivery";

export async function PATCH(request: Request) {
  const user = await trophyViewer();
  if (user instanceof NextResponse) return user;
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
  if (!canControlTrophySlack(user) || process.env.VERCEL_ENV !== "production") {
    return fail("Forbidden", 403);
  }
  if (!request.headers.get("content-type")?.startsWith("application/json")) return fail("JSON required.", 415);
  const input = await request.json().catch(() => null);
  if (typeof input?.enabled !== "boolean" || typeof input.generation !== "string") {
    return fail("Choose on or off.", 400);
  }
  if (input.enabled && !await checkTrophyChannel().catch(() => false)) {
    return fail("Couldn’t verify the Case Tracker bot in the linked Slack channel. Check its membership and channel access.", 409);
  }
  // Changing generation discards unsent posts from the previous session.
  // A stale browser cannot switch the bot back on after another tab disabled it.
  const { data, error } = await trophyDb().from("trophy_slack_settings")
    .update({ enabled: input.enabled, generation: crypto.randomUUID(), changed_by: user.id, changed_at: new Date().toISOString() })
    .eq("singleton", true).eq("generation", input.generation).select("enabled,generation").maybeSingle();
  if (error) return fail("Couldn’t save the Slack setting. Refresh to verify its status.", 503);
  if (!data) return fail("This setting changed. Refresh before trying again.", 409);
  return NextResponse.json(data);
}
