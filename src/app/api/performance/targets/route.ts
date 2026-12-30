import { NextResponse } from "next/server";
import { unauthorizedResponse, requireApiSession } from "@/lib/auth/api";
import { canManagePerformanceTargets, canViewPerformance } from "@/lib/performance/access";
import { listPerformanceTargets, saveFirmPeriodTarget, upsertPerformanceTarget } from "@/lib/performance/targets";
import { errorMessage } from "@/lib/utils";

export async function GET() {
  try {
    const sessionUser = await requireApiSession();
    if (!sessionUser) return unauthorizedResponse();
    if (!canViewPerformance(sessionUser.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    return NextResponse.json({ targets: await listPerformanceTargets() });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const sessionUser = await requireApiSession();
    if (!sessionUser) return unauthorizedResponse();
    if (!canManagePerformanceTargets(sessionUser.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const body = (await request.json()) as {
      metricKey: string;
      periodGrain: "week" | "month" | "quarter";
      targetValue: number;
      scope: "firm" | "role" | "user";
      scopeRole?: string | null;
      scopeUserId?: string | null;
      effectiveFrom: string;
      effectiveTo?: string | null;
      notes?: string | null;
      periodScoped?: boolean;
    };
    if (body.periodScoped) {
      if (body.scope !== "firm" || (body.periodGrain !== "month" && body.periodGrain !== "quarter")) {
        return NextResponse.json({ error: "Period goals must be firm month or quarter targets." }, { status: 400 });
      }
      if (!Number.isFinite(body.targetValue) || body.targetValue < 0) {
        return NextResponse.json({ error: "Enter a valid goal." }, { status: 400 });
      }
      const target = await saveFirmPeriodTarget({
        metricKey: body.metricKey,
        periodGrain: body.periodGrain,
        targetValue: body.targetValue,
        effectiveFrom: body.effectiveFrom,
        notes: body.notes,
        createdBy: sessionUser.id,
      });
      return NextResponse.json({ target, targets: await listPerformanceTargets() });
    }
    const target = await upsertPerformanceTarget({
      ...body,
      createdBy: sessionUser.id,
      closePrevious: true,
    });
    return NextResponse.json({ target });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 400 });
  }
}
