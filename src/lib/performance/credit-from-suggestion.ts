import { createPerformanceClient } from "@/lib/performance/db";
import {
  completeDeliverable,
  createDeliverable,
  listAllOpenDeliverables,
} from "@/lib/performance/deliverables";
import { classifyStageSuggestionTiming } from "@/lib/stage-suggestion-timing";
import { type PerformanceDeliverable, type PerformanceDeliverableType } from "@/lib/performance/types";
import { asYmdPrefix } from "@/lib/performance/weeks";
import { type CaseRecord, type StageSuggestion } from "@/lib/types";

/** Which weekly-goal type a confirmed Slack/pulse suggestion should credit, if any. */
export function performanceTypeFromStageSuggestion(
  suggestion: Pick<StageSuggestion, "suggestedStage" | "metadata">,
): PerformanceDeliverableType | null {
  const hint = suggestion.metadata?.performance_deliverable;
  if (hint === "discovery_responses") return "discovery_responses";
  if (suggestion.suggestedStage === "Dmd") return "demand_sent";
  if (suggestion.suggestedStage === "Lit") return "lawsuit_filed";
  return null;
}

/** One Demand / Lawsuit credit per case — re-confirming Slack should not mint another. */
export async function hasDoneDeliverableForCase(
  deliverableType: PerformanceDeliverableType,
  caseId: string,
  caseNumber: string,
  /** When set, only a done row with this same identity counts as the duplicate. */
  identityKey?: string | null,
) {
  const client = await createPerformanceClient();
  let query = client
    .from("performance_deliverables")
    .select("id")
    .eq("workflow_status", "done")
    .eq("deliverable_type", deliverableType)
    .or(`case_id.eq.${caseId},case_number.eq.${caseNumber}`);
  if (identityKey) query = query.eq("identity_key", identityKey);
  const { data } = await query.limit(1);
  return Boolean(data && data.length > 0);
}

const SINGLE_CREDIT_TYPES = new Set<PerformanceDeliverableType>([
  "lawsuit_filed",
  "demand_sent",
]);

export function isSingleCreditDeliverableType(type: PerformanceDeliverableType) {
  return SINGLE_CREDIT_TYPES.has(type);
}

/**
 * When Slack ✅ confirms a completed Demand / Lawsuit / Discovery pulse item, create the
 * performance credit using the Pulse pickup date (detectedAt) — not the click time.
 * Early-signal Demand/Lawsuit confirms still advance stage but do not count toward goals.
 */
export async function creditPerformanceFromStageSuggestion(input: {
  record: CaseRecord;
  suggestion: StageSuggestion;
  actorContactId?: string | null;
}): Promise<PerformanceDeliverable | null> {
  const deliverableType = performanceTypeFromStageSuggestion(input.suggestion);
  if (!deliverableType) return null;

  const timing = classifyStageSuggestionTiming(input.suggestion);
  // Discovery Slack copy always asks to count the deliverable; Demand/Lawsuit only when completed.
  if (deliverableType !== "discovery_responses" && timing !== "completed") return null;

  const signalDay =
    asYmdPrefix(input.suggestion.detectedAt) || asYmdPrefix(input.suggestion.confirmedAt) || null;
  if (!signalDay) return null;

  const caseId = input.record.shared.id;
  const caseNumber = input.record.shared.caseNumber;

  if (await hasDoneDeliverableForCase(deliverableType, caseId, caseNumber)) return null;

  const open = await listAllOpenDeliverables().catch(() => [] as PerformanceDeliverable[]);
  let deliverable =
    open.find(
      (d) =>
        d.deliverableType === deliverableType &&
        ((d.caseId && d.caseId === caseId) ||
          d.caseNumber.toLowerCase() === caseNumber.toLowerCase()),
    ) ?? null;

  if (!deliverable) {
    deliverable = await createDeliverable(
      {
        caseId,
        caseNumber,
        clientNameSnapshot: input.record.shared.clientName,
        deliverableType,
        attorneyUserId: input.record.shared.attorneyId,
        assigneeUserId: input.record.shared.paralegalId,
        identifiedBy: input.actorContactId ?? undefined,
        notes:
          input.suggestion.excerpt ||
          (typeof input.suggestion.metadata?.pulse_label === "string"
            ? input.suggestion.metadata.pulse_label
            : "Confirmed from Slack pulse"),
      },
      input.actorContactId,
    );
  }

  return completeDeliverable({
    deliverableId: deliverable.id,
    completionSource: "confirmed_event",
    actorUserId: input.actorContactId,
    completedAt: `${signalDay}T18:00:00.000Z`,
  });
}
