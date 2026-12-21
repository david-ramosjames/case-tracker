import { NextResponse } from "next/server";
import { requireApiSession, unauthorizedResponse } from "@/lib/auth/api";
import { canViewPerformanceOverview } from "@/lib/performance/access";
import {
  buildSignedMonthCsv,
  listIntakeSignedLeads,
  listSignedCasesCountedInMonth,
} from "@/lib/performance/overview-data";
import { chicagoDateParts, chicagoTodayYmd } from "@/lib/performance/weeks";
import { getCases } from "@/lib/supabase/services";

export const dynamic = "force-dynamic";

export async function GET() {
  const sessionUser = await requireApiSession();
  if (!sessionUser) return unauthorizedResponse();
  if (!canViewPerformanceOverview(sessionUser.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parts = chicagoDateParts();
  const today = chicagoTodayYmd();
  const [records, leads] = await Promise.all([
    getCases({ includeQuo: false, includeSignFlow: false }),
    listIntakeSignedLeads(),
  ]);
  const rows = listSignedCasesCountedInMonth(records, leads, parts.year, parts.month, today);
  const month = `${parts.year}-${String(parts.month).padStart(2, "0")}`;
  const csv = buildSignedMonthCsv(rows);

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="signed-cases-${month}.csv"`,
    },
  });
}
