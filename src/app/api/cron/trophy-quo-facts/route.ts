import { NextResponse } from "next/server";
import { getCronSecret } from "@/lib/slack/config";
import { trophyClock } from "@/lib/trophy/clock";
import { publishTrophies } from "@/lib/trophy/publish";

export const maxDuration = 800;
export const dynamic = "force-dynamic";

// Retain the existing Trophy Room route. No shared scheduling or performance edits.
export async function GET(request: Request) {
  const secret = getCronSecret();
  if (!secret || request.headers.get("authorization") !== "Bearer " + secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const now = new Date();
  const clock = trophyClock(now);
  if (!clock.scheduled && new URL(request.url).searchParams.get("force") !== "true") {
    return NextResponse.json({ skipped: true });
  }
  try {
    const result = await publishTrophies({ kind: "refresh" }, now);
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    console.error("Trophy publish failed", (e as { code?: string }).code ?? "source unavailable");
    return NextResponse.json({ error: "Trophy refresh failed. Check the trophy migration and connected sources." }, { status: 503 });
  }
}
