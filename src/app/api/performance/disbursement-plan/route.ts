import { NextResponse } from "next/server";
import { unauthorizedResponse, requireApiSession } from "@/lib/auth/api";
import { canViewPerformance } from "@/lib/performance/access";
import { syncDisbursementPlanDeliverable } from "@/lib/performance/disbursement-plan-deliverable";
import { coerceDisbursementPlan } from "@/lib/results-workflow-ui";
import { getCaseById, updateTrackerEntry } from "@/lib/supabase/services";
import { type DisbursementPlan } from "@/lib/types";
import { errorMessage } from "@/lib/utils";

const PLANS: DisbursementPlan[] = ["This Week", "Next Week", "2+ Weeks"];

/**
 * Move a Results-plan disbursement board row between This Week / Next Week / 2+ Weeks
 * without wiping other result fields. Going forward, This Week / Next Week also create
 * (or update) a real disbursement deliverable so Origin uses the actual created_at.
 */
export async function POST(request: Request) {
  try {
    const sessionUser = await requireApiSession();
    if (!sessionUser) return unauthorizedResponse();
    if (!canViewPerformance(sessionUser.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = (await request.json()) as { caseId?: string; plan?: string };
    const caseId = body.caseId?.trim();
    const plan = body.plan?.trim() as DisbursementPlan | undefined;
    if (!caseId || !plan || !PLANS.includes(plan)) {
      return NextResponse.json(
        { error: "caseId and plan (This Week | Next Week | 2+ Weeks) are required." },
        { status: 400 },
      );
    }

    const record = await getCaseById(caseId);
    if (!record) {
      return NextResponse.json({ error: "Case not found." }, { status: 404 });
    }

    const previousPlan = coerceDisbursementPlan(record.tracker.result.disbursementPlan);
    const nextResult = { ...record.tracker.result, disbursementPlan: plan };
    const { tracker } = await updateTrackerEntry(
      caseId,
      { result: nextResult },
      {
        actor: { userId: sessionUser.id, userName: sessionUser.name },
        markReviewed: true,
        changeInput: { result: nextResult },
      },
    );

    await syncDisbursementPlanDeliverable({
      caseId,
      caseNumber: record.shared.caseNumber,
      clientName: record.shared.clientName,
      attorneyUserId: record.shared.attorneyId,
      paralegalUserId: record.shared.paralegalId,
      plan,
      previousPlan,
      actorUserId: sessionUser.id,
    }).catch(() => null);

    return NextResponse.json({ tracker, plan });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 400 });
  }
}
