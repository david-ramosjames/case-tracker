import {
  cancelDeliverable,
  commitDeliverableToWeek,
  createDeliverable,
  DuplicateDeliverableError,
  listOpenDeliverablesForCase,
  uncommitDeliverableToBacklog,
  updateDeliverable,
} from "@/lib/performance/deliverables";
import { type PerformanceDeliverable } from "@/lib/performance/types";
import { shiftWeekStart, weekEndFromStart, weekStartMondayCt } from "@/lib/performance/weeks";
import { getCaseById, updateTrackerEntry } from "@/lib/supabase/services";
import { type DisbursementPlan } from "@/lib/types";

const RESULTS_PLAN_LABEL = "Disbursement (Results plan)";
const RESULTS_PLAN_NOTE_PREFIX = "Results plan:";

export function isResultsPlanDisbursement(
  d: Pick<PerformanceDeliverable, "deliverableType" | "notes" | "documentLabel">,
) {
  if (d.deliverableType !== "disbursement" && d.deliverableType !== "other") return false;
  const notes = d.notes ?? "";
  const label = d.documentLabel ?? "";
  return notes.includes(RESULTS_PLAN_NOTE_PREFIX) || label.includes("Results plan");
}

/** Map a work-plan expected day onto the Results Plan bucket for the current week. */
export function disbursementPlanForExpectedDate(
  ymd: string,
  thisWeekStart: string = weekStartMondayCt(),
): DisbursementPlan {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return "2+ Weeks";
  if (ymd <= weekEndFromStart(thisWeekStart)) return "This Week";
  if (ymd <= weekEndFromStart(shiftWeekStart(thisWeekStart, 1))) return "Next Week";
  return "2+ Weeks";
}

function plannedDateFor(plan: "This Week" | "Next Week") {
  const thisWeek = weekStartMondayCt();
  return plan === "This Week" ? thisWeek : shiftWeekStart(thisWeek, 1);
}

/**
 * Going forward: when Results plan becomes This Week / Next Week, create a real
 * disbursement deliverable so Origin/Days use the actual created_at. No backfill —
 * existing plan-only cases keep the synthetic board row until someone changes the plan.
 */
export async function syncDisbursementPlanDeliverable(input: {
  caseId: string;
  caseNumber: string;
  clientName: string;
  attorneyUserId: string | null;
  paralegalUserId: string | null;
  plan: DisbursementPlan;
  previousPlan?: DisbursementPlan | null;
  actorUserId?: string | null;
  /** Keep the day someone picked on the work plan instead of resetting to Monday. */
  requestedCompletionDate?: string | null;
}): Promise<PerformanceDeliverable | null> {
  if (input.previousPlan != null && input.previousPlan === input.plan) return null;

  const open = await listOpenDeliverablesForCase({
    caseId: input.caseId,
    deliverableTypes: ["disbursement", "other"],
  });
  const existing = open.find(isResultsPlanDisbursement) ?? null;

  if (input.plan === "2+ Weeks") {
    if (!existing) return null;
    return cancelDeliverable({
      deliverableId: existing.id,
      reason: "Moved to 2+ Weeks on Results plan",
      actorUserId: input.actorUserId,
    });
  }

  const plannedDate = plannedDateFor(input.plan);
  const requestedDate = input.requestedCompletionDate?.trim() || plannedDate;
  const notes = `${RESULTS_PLAN_NOTE_PREFIX} ${input.plan}`;

  if (existing) {
    await updateDeliverable({
      deliverableId: existing.id,
      notes,
      requestedCompletionDate: requestedDate,
      documentLabel: RESULTS_PLAN_LABEL,
      ...(existing.deliverableType !== "disbursement" ? { deliverableType: "disbursement" as const } : {}),
      actorUserId: input.actorUserId,
    });
    if (input.plan === "This Week" && existing.workflowStatus !== "committed") {
      return (
        await commitDeliverableToWeek({
          deliverableId: existing.id,
          weekStart: plannedDate,
          plannedDate,
          actorUserId: input.actorUserId,
        })
      ).deliverable;
    }
    if (input.plan === "Next Week" && existing.workflowStatus === "committed") {
      return uncommitDeliverableToBacklog({
        deliverableId: existing.id,
        actorUserId: input.actorUserId,
      });
    }
    return existing;
  }

  try {
    const created = await createDeliverable(
      {
        caseId: input.caseId,
        caseNumber: input.caseNumber,
        clientNameSnapshot: input.clientName,
        deliverableType: "disbursement",
        attorneyUserId: input.attorneyUserId,
        assigneeUserId: input.paralegalUserId,
        documentLabel: RESULTS_PLAN_LABEL,
        notes,
        plannedDate,
        requestedCompletionDate: plannedDate,
      },
      input.actorUserId,
    );
    if (input.plan === "This Week") {
      return (
        await commitDeliverableToWeek({
          deliverableId: created.id,
          weekStart: plannedDate,
          plannedDate,
          actorUserId: input.actorUserId,
        })
      ).deliverable;
    }
    return created;
  } catch (err) {
    if (err instanceof DuplicateDeliverableError) return err.existing;
    throw err;
  }
}

/**
 * A work-plan date change on a Results-plan disbursement updates the Results tab Plan.
 * The chosen day is kept. This Week / Next Week / 2+ Weeks follows that day.
 */
export async function syncResultsPlanFromExpectedDate(input: {
  caseId: string;
  expectedDate: string;
  actorUserId?: string | null;
  actorName?: string | null;
}): Promise<DisbursementPlan | null> {
  const record = await getCaseById(input.caseId);
  if (!record) return null;
  const plan = disbursementPlanForExpectedDate(input.expectedDate);
  const partyPlans = record.tracker.disbursements.map(
    (party) => party.disbursementPlan ?? record.tracker.result.disbursementPlan,
  );
  const previousPlan =
    record.tracker.disbursements.length > 1
      ? partyPlans.includes("This Week")
        ? "This Week"
        : partyPlans.includes("Next Week")
          ? "Next Week"
          : "2+ Weeks"
      : record.tracker.result.disbursementPlan;

  if (previousPlan !== plan || record.tracker.result.disbursementPlan !== plan) {
    const nextResult = { ...record.tracker.result, disbursementPlan: plan };
    await updateTrackerEntry(
      input.caseId,
      {
        result: nextResult,
        ...(record.tracker.disbursements.length > 1
          ? {
              disbursementWorkflows: record.tracker.disbursements.map((party) => ({
                id: party.id,
                disbursementPlan: plan,
              })),
            }
          : {}),
      },
      {
        actor: { userId: input.actorUserId ?? undefined, userName: input.actorName ?? "Work plan" },
        markReviewed: true,
        changeInput: { result: nextResult },
      },
    );
  }

  if (previousPlan !== plan) {
    await syncDisbursementPlanDeliverable({
      caseId: input.caseId,
      caseNumber: record.shared.caseNumber,
      clientName: record.shared.clientName,
      attorneyUserId: record.shared.attorneyId,
      paralegalUserId: record.shared.paralegalId,
      plan,
      previousPlan,
      actorUserId: input.actorUserId,
      requestedCompletionDate: input.expectedDate,
    });
  }
  return plan;
}
