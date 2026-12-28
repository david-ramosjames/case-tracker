import { isExcludedDiscoveryCredit, isExcludedDiscoverySignal } from "@/lib/performance/discovery-rules";
import { createPerformanceClient } from "@/lib/performance/db";
import {
  completeDeliverable,
  createDeliverable,
  listAllOpenDeliverables,
} from "@/lib/performance/deliverables";
import { classifyStageSuggestionTiming } from "@/lib/stage-suggestion-timing";
import { type PerformanceDeliverable, type PerformanceDeliverableType } from "@/lib/performance/types";
import { asYmdPrefix } from "@/lib/performance/weeks";
import { normalizeDiscoveryText } from "@/lib/performance/discovery-text";
import { demandNotesText, demandPartyKey, demandSignalCoveredByDone } from "@/lib/performance/demand-credit";

import { workDay } from "./live-work";
export { normalizeDiscoveryText };
import { type CaseRecord, type StageSuggestion } from "@/lib/types";

/** Which weekly-goal type a confirmed Slack/pulse suggestion should credit, if any. */
export function performanceTypeFromStageSuggestion(
  suggestion: Pick<StageSuggestion, "suggestedStage" | "metadata"> & { excerpt?: string },
): PerformanceDeliverableType | null {
  if (suggestion.metadata?.stage_only || isExcludedDiscoverySignal(suggestion)) return null;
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

export function discoverySignalTopic(value: string | null | undefined) {
  const text = normalizeDiscoveryText(value);
  if (!text) return "";
  if (text.includes("disclos")) return "disclosure";
  if (text.includes("supplement")) return "supplemental";
  if (
    text.includes("discover") ||
    text.includes("response") ||
    text.includes("rog") ||
    text.includes("rfp")
  ) {
    return "responses";
  }
  return text;
}

/** A done discovery row already covers this Slack signal when the topic and week match. */
export function discoveryCreditCoversSignal(
  done: {
    notes?: string | null;
    documentLabel?: string | null;
    identityLabel?: string | null;
    completedAt?: string | null;
  },
  signalText: string | null | undefined,
  signalDay: string | null | undefined,
) {
  const topic = discoverySignalTopic(signalText);
  if (!topic || !signalDay) return false;
  const doneTopic = discoverySignalTopic(
    [done.notes, done.documentLabel, done.identityLabel].filter(Boolean).join(" "),
  );
  if (doneTopic !== topic) return false;
  const doneDay = (done.completedAt ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(doneDay) || !/^\d{4}-\d{2}-\d{2}$/.test(signalDay)) return false;
  const gap = Math.abs(Date.parse(`${doneDay}T12:00:00Z`) - Date.parse(`${signalDay}T12:00:00Z`)) / 86_400_000;
  return gap <= 14;
}

export async function discoverySignalAlreadyCredited(input: {
  caseId: string;
  caseNumber: string;
  stageSuggestionId?: string | null;
  signalDay?: string | null;
}) {
  const client = await createPerformanceClient();
  let excerpt = "";
  if (input.stageSuggestionId) {
    const { data: current } = await client
      .from("case_tracker_stage_suggestions")
      .select("id, excerpt")
      .eq("id", input.stageSuggestionId)
      .maybeSingle();
    excerpt = typeof current?.excerpt === "string" ? current.excerpt : "";
    const normalized = normalizeDiscoveryText(excerpt);
    if (normalized) {
      const { data: siblings } = await client
        .from("case_tracker_stage_suggestions")
        .select("id, excerpt, confirmed_at")
        .eq("case_id", input.caseId);
      const sameConfirmed = (siblings ?? []).some(
        (row) =>
          row.id !== input.stageSuggestionId &&
          Boolean(row.confirmed_at) &&
          normalizeDiscoveryText(typeof row.excerpt === "string" ? row.excerpt : "") === normalized,
      );
      if (
        sameConfirmed &&
        (await hasDoneDeliverableForCase("discovery_responses", input.caseId, input.caseNumber))
      ) {
        return true;
      }
    }
  }

  if (!excerpt || !input.signalDay) return false;
  const { data: doneRows } = await client
    .from("performance_deliverables")
    .select("notes, document_label, identity_label, completed_at")
    .eq("workflow_status", "done")
    .eq("deliverable_type", "discovery_responses")
    .or(`case_id.eq.${input.caseId},case_number.eq.${input.caseNumber}`);
  return (doneRows ?? []).some((row) =>
    discoveryCreditCoversSignal(
      {
        notes: typeof row.notes === "string" ? row.notes : null,
        documentLabel: typeof row.document_label === "string" ? row.document_label : null,
        identityLabel: typeof row.identity_label === "string" ? row.identity_label : null,
        completedAt: typeof row.completed_at === "string" ? row.completed_at : null,
      },
      excerpt,
      input.signalDay,
    ),
  );
}

const SINGLE_CREDIT_TYPES = new Set<PerformanceDeliverableType>([
  "lawsuit_filed",
]);

/** Done demand notes already on this case, used to decide whether a later send is new. */
export async function doneDemandTextsForCase(caseId: string, caseNumber: string) {
  const client = await createPerformanceClient();
  const { data } = await client
    .from("performance_deliverables")
    .select("notes, document_label, identity_label")
    .eq("workflow_status", "done")
    .eq("deliverable_type", "demand_sent")
    .or(`case_id.eq.${caseId},case_number.eq.${caseNumber}`);
  return (data ?? []).map((row) =>
    demandNotesText({
      notes: typeof row.notes === "string" ? row.notes : null,
      documentLabel: typeof row.document_label === "string" ? row.document_label : null,
      identityLabel: typeof row.identity_label === "string" ? row.identity_label : null,
    }),
  );
}

export async function demandSignalAlreadyCredited(
  caseId: string,
  caseNumber: string,
  signalText: string | null | undefined,
) {
  return demandSignalCoveredByDone(await doneDemandTextsForCase(caseId, caseNumber), signalText);
}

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
  if ((input.suggestion.metadata?.pulse_event || deliverableType !== "discovery_responses") && timing !== "completed") return null;

  const signalDay =
    workDay(input.suggestion) || asYmdPrefix(input.suggestion.detectedAt) || asYmdPrefix(input.suggestion.confirmedAt) || null;
  if (!signalDay) return null;

  const caseId = input.record.shared.id;
  const caseNumber = input.record.shared.caseNumber;

  if (deliverableType === "demand_sent") {
    if (await demandSignalAlreadyCredited(caseId, caseNumber, input.suggestion.excerpt)) return null;
  } else if (await hasDoneDeliverableForCase(deliverableType, caseId, caseNumber)) return null;

  const open = await listAllOpenDeliverables().catch(() => [] as PerformanceDeliverable[]);
  const signalParty = deliverableType === "demand_sent" ? demandPartyKey(input.suggestion.excerpt) : null;
  let deliverable =
    open.find((d) => {
      if (d.deliverableType !== deliverableType || isExcludedDiscoveryCredit(d)) return false;
      if (!((d.caseId && d.caseId === caseId) || d.caseNumber.toLowerCase() === caseNumber.toLowerCase())) {
        return false;
      }
      if (!signalParty) return true;
      const openParty = demandPartyKey(demandNotesText(d));
      return !openParty || openParty === signalParty;
    }) ?? null;

  if (!deliverable) {
    const notes =
      input.suggestion.excerpt ||
      (typeof input.suggestion.metadata?.pulse_label === "string"
        ? input.suggestion.metadata.pulse_label
        : "Confirmed from Slack pulse");
    deliverable = await createDeliverable(
      {
        caseId,
        caseNumber,
        clientNameSnapshot: input.record.shared.clientName,
        deliverableType,
        attorneyUserId: input.record.shared.attorneyId,
        assigneeUserId: input.record.shared.paralegalId,
        identifiedBy: input.actorContactId ?? undefined,
        notes,
        allowSimilarNotesDuplicate:
          deliverableType === "demand_sent" && demandPartyKey(notes) != null,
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
