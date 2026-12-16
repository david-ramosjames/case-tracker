import { NextResponse } from "next/server";

export const maxDuration = 800;
export const dynamic = "force-dynamic";

import {
  getCentralHour,
  isSlackReminderCleanupWindow,
} from "@/lib/cron/daily-cron-run";
import { runDailyJob } from "@/lib/cron/daily-jobs";
import { getCronSecret } from "@/lib/slack/config";
import { notifyDailyJobResult } from "@/lib/slack/daily-job-notify";
import { errorMessage } from "@/lib/utils";

/**
 * Delete stale Case Tracker completeness/freshness/legacy Slack reminder posts.
 * Schedule: 8 PM–midnight America/Chicago (cursor-resumable across hours).
 * vercel.json fires CDT/CST UTC equivalents; the Central-hour gate picks which run.
 *
 * Kept off the morning chained cron so channel-history scans get their own budget.
 */
export async function GET(request: Request) {
  const secret = getCronSecret();
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 500 });
  }
  const auth = request.headers.get("authorization");
  if (auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const force = searchParams.get("force") === "true";
  const dryRun = searchParams.get("dryRun") === "true";
  const caseNumber = searchParams.get("caseNumber")?.trim() || undefined;
  const historyBackfill =
    searchParams.get("historyBackfill") === "true"
      ? true
      : searchParams.get("historyBackfill") === "false"
        ? false
        : undefined;

  if (!force && !isSlackReminderCleanupWindow()) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      reason: "Outside 8 PM–midnight Central cleanup window",
      centralHour: getCentralHour(),
    });
  }

  try {
    const result = await runDailyJob("slackReminderCleanup", {
      force: true,
      dryRun,
      caseNumber,
      historyBackfill,
    });
    const slackNotify = await notifyDailyJobResult("slackReminderCleanup", result, { source: "cron" });
    return NextResponse.json({
      ...result,
      slackNotify,
    });
  } catch (error) {
    const message = errorMessage(error) || "Slack reminder cleanup failed.";
    console.error("Slack reminder cleanup cron failed", message, error);
    try {
      await notifyDailyJobResult(
        "slackReminderCleanup",
        { ok: false, step: "slackReminderCleanup", error: message },
        { source: "cron", fatalError: message },
      );
    } catch (notifyError) {
      console.error("Failed to notify Slack reminder cleanup failure", notifyError);
    }
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
