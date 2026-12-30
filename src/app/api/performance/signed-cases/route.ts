import { NextResponse } from "next/server";
import { requireApiSession, unauthorizedResponse } from "@/lib/auth/api";
import { canViewPerformanceOverview } from "@/lib/performance/access";
import {
  buildSignedMonthCsv,
  listIntakeSignedLeads,
  listSignedCasesCountedInMonth,
} from "@/lib/performance/overview-data";
import {
  currentMonthPeriod,
  overviewMonthOptions,
  parseMonthKey,
  throughYmdForMonth,
} from "@/lib/performance/overview-periods";
import { listPerformanceTargets } from "@/lib/performance/targets";
import { chicagoTodayYmd } from "@/lib/performance/weeks";
import { getCases } from "@/lib/supabase/services";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const sessionUser = await requireApiSession();
  if (!sessionUser) return unauthorizedResponse();
  if (!canViewPerformanceOverview(sessionUser.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const today = chicagoTodayYmd();
  const requested = new URL(request.url).searchParams.get("month") ?? undefined;
  const [records, leads, targets] = await Promise.all([
    getCases({ includeQuo: false, includeSignFlow: false }),
    listIntakeSignedLeads(),
    listPerformanceTargets(),
  ]);
  const current = currentMonthPeriod(today);
  const parsed = parseMonthKey(requested, current);
  const allowed = overviewMonthOptions(today, targets);
  const month = allowed.some((option) => option.key === parsed.key) ? parsed : current;
  const monthStart = `${month.key}-01`;
  const through = today < monthStart ? "0000-01-01" : throughYmdForMonth(month, today);
  const rows = listSignedCasesCountedInMonth(records, leads, month.year, month.month, through);
  const csv = buildSignedMonthCsv(rows);

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="signed-cases-${month.key}.csv"`,
    },
  });
}
