import { NextResponse } from "next/server";
import { trophyViewer } from "@/lib/trophy/terms-access";
import { isMonday, trophyClock } from "@/lib/trophy/clock";
import { loadWeeklyWinnersForWeek } from "@/lib/trophy/load-winners";

export const dynamic = "force-dynamic";

/** GET /api/trophy/winners?week=YYYY-MM-DD — winners for one closed Monday-start week. */
export async function GET(request: Request) {
  try {
    const user = await trophyViewer();
    if (user instanceof NextResponse) return user;
    const week = new URL(request.url).searchParams.get("week") ?? "";
    if (!isMonday(week)) return NextResponse.json({ error: "Enter a Monday." }, { status: 400 });
    const clock = trophyClock();
    if (week >= clock.current || (week === clock.prior && !clock.publish)) {
      return NextResponse.json({ error: "Results are under review." }, { status: 409 });
    }
    const result = await loadWeeklyWinnersForWeek(week);
    return result ? NextResponse.json(result) : NextResponse.json({ error: "No published result." }, { status: 404 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load winners";
    const status = message.toLowerCase().includes("login") ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
