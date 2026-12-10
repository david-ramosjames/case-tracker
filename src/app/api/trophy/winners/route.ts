import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth/session";
import { weekStartMondayCt } from "@/lib/performance/weeks";
import { loadWeeklyWinnersForWeek } from "@/lib/trophy/load-winners";

export const dynamic = "force-dynamic";

/** GET /api/trophy/winners?week=YYYY-MM-DD — winners for one closed Monday-start week. */
export async function GET(request: Request) {
  try {
    await requireSessionUser();
    const week = new URL(request.url).searchParams.get("week") ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) {
      return NextResponse.json({ error: "week must be YYYY-MM-DD" }, { status: 400 });
    }
    const parsed = new Date(`${week}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.getUTCDay() !== 1) {
      return NextResponse.json({ error: "week must be a Monday" }, { status: 400 });
    }
    if (week >= weekStartMondayCt()) {
      return NextResponse.json({ error: "Only closed weeks have winners" }, { status: 400 });
    }
    return NextResponse.json(await loadWeeklyWinnersForWeek(week));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load winners";
    const status = message.toLowerCase().includes("login") ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
