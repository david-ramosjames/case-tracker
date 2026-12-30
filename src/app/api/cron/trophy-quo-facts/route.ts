import { after, NextResponse } from "next/server";
import { getCronSecret } from "@/lib/slack/config";
import { trophyClock } from "@/lib/trophy/clock";
import { publishTrophies } from "@/lib/trophy/publish";
import { trophyDb } from "@/lib/trophy/repository";
import { checkTrophyDelivery } from "@/lib/trophy/slack-delivery";

export const maxDuration = 800;
export const dynamic = "force-dynamic";

// Check for changes each minute. Keep the full hourly and Monday jobs even
// if the activity check is unavailable or no completed work has changed.
export async function GET(request: Request) {
  const secret = getCronSecret();
  if (!secret || request.headers.get("authorization") !== "Bearer " + secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const now = new Date();
  const clock = trophyClock(now);
  const full = clock.scheduled || new URL(request.url).searchParams.get("force") === "true";
  try {
    const { data, error } = await trophyDb().rpc("trophy_activity_check", {
      p_current: clock.current, p_since: clock.reviewing || clock.seal ? clock.prior : clock.current,
      p_today: clock.today,
    });
    if (error && !full) throw error;
    if (data?.checkSlack) after(async () => {
      try { await checkTrophyDelivery(clock.current); }
      catch { console.warn("Trophy Slack readiness check unavailable."); }
    });
    if (!full && !data?.changed && !data?.retry) return NextResponse.json({ skipped: true });
    const result = await publishTrophies({ kind: "refresh", activityKey: data?.token }, now);
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    console.error("Trophy publish failed", (e as { code?: string }).code ?? "source unavailable");
    return NextResponse.json({ error: "Trophy refresh failed. Check the trophy migration and connected sources." }, { status: 503 });
  }
}
