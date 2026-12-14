import { NextResponse } from "next/server";
import { unauthorizedResponse, requireApiSession } from "@/lib/auth/api";
import { syncDisbursementPlanDeliverable } from "@/lib/performance/disbursement-plan-deliverable";
import { coerceDisbursementPlan } from "@/lib/results-workflow-ui";
import { getCaseById, deleteTrackerCase, updateSharedCaseFields, updateTrackerEntry } from "@/lib/supabase/services";
import { resultsRowWorkflow } from "@/lib/results-period";
import { type CaseRecord, type CaseStatus, type DisbursementPartyOverrideInput, type DisbursementPartyWorkflowInput, type DisbursementPlan, type ManualDisbursementInput, type SettlementResult, type TrackerUpdateInput } from "@/lib/types";

function aggregateResultsPlan(record: CaseRecord): DisbursementPlan {
  if (record.tracker.disbursements.length <= 1) {
    return coerceDisbursementPlan(record.tracker.result.disbursementPlan);
  }
  const plans = record.tracker.disbursements.map(
    (party) => resultsRowWorkflow(record, party).disbursementPlan,
  );
  if (plans.includes("This Week")) return "This Week";
  if (plans.includes("Next Week")) return "Next Week";
  return "2+ Weeks";
}

export async function PATCH(request: Request, { params }: { params: Promise<{ caseId: string }> }) {
  try {
    const sessionUser = await requireApiSession();
    if (!sessionUser) return unauthorizedResponse();

    const { caseId } = await params;
    const input = (await request.json()) as {
      shared?: {
        status?: CaseStatus;
        caseType?: string;
        dateSigned?: string;
        dateOfIncident?: string | null;
        preferredLanguage?: "en" | "es";
        secondaryLanguage?: "en" | "es" | null;
        usesEve?: boolean;
      };
      tracker?: TrackerUpdateInput & {
        result?: SettlementResult;
        manualDisbursements?: ManualDisbursementInput[];
        disbursementOverrides?: DisbursementPartyOverrideInput[];
        disbursementWorkflows?: DisbursementPartyWorkflowInput[];
      };
      changeInput?: TrackerUpdateInput & { result?: SettlementResult };
      markReviewed?: boolean;
      manualDisbursements?: ManualDisbursementInput[];
      disbursementOverrides?: DisbursementPartyOverrideInput[];
      disbursementWorkflows?: DisbursementPartyWorkflowInput[];
    } & TrackerUpdateInput & {
        result?: SettlementResult;
        manualDisbursements?: ManualDisbursementInput[];
        disbursementOverrides?: DisbursementPartyOverrideInput[];
        disbursementWorkflows?: DisbursementPartyWorkflowInput[];
      };
    const trackerInput = {
      ...(input.tracker ?? input),
      manualDisbursements: input.manualDisbursements ?? input.tracker?.manualDisbursements,
      disbursementOverrides: input.disbursementOverrides ?? input.tracker?.disbursementOverrides,
      disbursementWorkflows: input.disbursementWorkflows ?? input.tracker?.disbursementWorkflows,
    };
    const changeInput = input.changeInput ?? trackerInput;

    const partyPlanChanged = Boolean(
      trackerInput.disbursementWorkflows?.some((row) => row.disbursementPlan !== undefined),
    );
    const nextPlan =
      trackerInput.result && "disbursementPlan" in trackerInput.result
        ? coerceDisbursementPlan(trackerInput.result.disbursementPlan)
        : null;
    const before =
      nextPlan != null || partyPlanChanged ? await getCaseById(caseId).catch(() => null) : null;
    const previousPlan = before
      ? partyPlanChanged
        ? aggregateResultsPlan(before)
        : coerceDisbursementPlan(before.tracker.result.disbursementPlan)
      : null;

    if (input.shared) {
      await updateSharedCaseFields(caseId, input.shared);
    }

    const { tracker, activity } = await updateTrackerEntry(caseId, trackerInput, {
      actor: { userId: sessionUser.id, userName: sessionUser.name },
      shared: input.shared,
      markReviewed: input.markReviewed,
      changeInput,
    });

    if ((nextPlan != null || partyPlanChanged) && before) {
      const after = partyPlanChanged ? await getCaseById(caseId).catch(() => null) : null;
      const planToSync = partyPlanChanged && after ? aggregateResultsPlan(after) : nextPlan;
      if (planToSync != null) {
        await syncDisbursementPlanDeliverable({
          caseId,
          caseNumber: before.shared.caseNumber,
          clientName: before.shared.clientName,
          attorneyUserId: before.shared.attorneyId,
          paralegalUserId: before.shared.paralegalId,
          plan: planToSync,
          previousPlan,
          actorUserId: sessionUser.id,
        }).catch(() => null);
      }
    }

    return NextResponse.json({ tracker, activity });
  } catch (error) {
    console.error("Unable to update tracker entry", error);
    const message =
      error instanceof Error
        ? error.message
        : typeof error === "object" && error && "message" in error && typeof error.message === "string"
          ? error.message
          : "Unable to update tracker entry.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ caseId: string }> }) {
  try {
    const sessionUser = await requireApiSession();
    if (!sessionUser) return unauthorizedResponse();
    if (sessionUser.role !== "admin" && sessionUser.role !== "super_admin") {
      return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    }

    const { caseId } = await params;
    const deleteDocketflowCase = new URL(request.url).searchParams.get("deleteDocketflowCase") === "true";
    const result = await deleteTrackerCase(caseId, { deleteDocketflowCase });

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("Unable to delete tracker case", error);
    const message = error instanceof Error ? error.message : "Unable to delete tracker case.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
