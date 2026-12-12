import { NextResponse } from "next/server";

export const maxDuration = 800;
export const dynamic = "force-dynamic";

import { getCentralHour } from "@/lib/cron/daily-cron-run";
import { trophyStaff, trophyPeopleFromUsers } from "@/lib/trophy/staff";
import { syncIntakeWeekFactsFromReporting } from "@/lib/trophy/intake-facts";
import { getCases, getUsers } from "@/lib/supabase/services";
import { syncQuoWeekFactsFromReporting } from "@/lib/trophy/quo-facts";
import { getCronSecret } from "@/lib/slack/config";
import { errorMessage } from "@/lib/utils";

function isTrophyQuoFactsWindow(now = new Date()) {
  return getCentralHour(now) === 20;
}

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

  if (!force && !isTrophyQuoFactsWindow()) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      reason: "Outside 8 PM Central trophy Quo sync window",
      centralHour: getCentralHour(),
    });
  }

  try {
    const records = await getCases({ includeQuo: false, includeSignFlow: false });
    const result = await syncQuoWeekFactsFromReporting({ records, weeksBack: 8 });
    const intake = await getUsers().then(trophyStaff).then((staff) =>
      syncIntakeWeekFactsFromReporting(records, trophyPeopleFromUsers(staff)),
    ).catch(() => ({ synced: 0, reason: "staff_unavailable" }));
    return NextResponse.json({ ok: result.reason === "ok", result, intake });
  } catch (error) {
    const message = errorMessage(error) || "Trophy Quo facts cron failed.";
    console.error("Trophy Quo facts cron failed", message, error);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}