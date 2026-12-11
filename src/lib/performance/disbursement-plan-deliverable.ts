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
import { shiftWeekStart, weekStartMondayCt } from "@/lib/performance/weeks";
import { type DisbursementPlan } from "@/lib/types";

const RESULTS_PLAN_LABEL = "Disbursement (Results plan)";
const RESULTS_PLAN_NOTE_PREFIX = "Results plan:";

export function isResultsPlanDisbursement(
  d: Pick<PerformanceDeliverable, "deliverableType" | "notes" | "documentLabel">,
) {
  if (d.deliverableType !== "disbursement") return false;
  const notes = d.notes ?? "";
  const label = d.documentLabel ?? "";
  return notes.includes(RESULTS_PLAN_NOTE_PREFIX) || label.includes("Results plan");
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
}): Promise<PerformanceDeliverable | null> {
  if (input.previousPlan != null && input.previousPlan === input.plan) return null;

  const open = await listOpenDeliverablesForCase({
    caseId: input.caseId,
    deliverableTypes: ["disbursement"],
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
  const notes = `${RESULTS_PLAN_NOTE_PREFIX} ${input.plan}`;

  if (existing) {
    await updateDeliverable({
      deliverableId: existing.id,
      notes,
      requestedCompletionDate: plannedDate,
      documentLabel: RESULTS_PLAN_LABEL,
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
