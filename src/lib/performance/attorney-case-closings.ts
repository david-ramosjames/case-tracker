import { isCaseFullyDisbursed } from "@/lib/case-status";
import { countClientsInName } from "@/lib/performance/client-share";
import { type PerformanceDeliverable } from "@/lib/performance/types";
import { asYmdPrefix, isDateInWeek } from "@/lib/performance/weeks";
import { type CaseRecord } from "@/lib/types";

export type AttorneyCaseClosing = {
  deliverable: PerformanceDeliverable;
  metricKey: "settlement" | "disbursement";
  credit: number;
  caseId: string;
  day: string;
};

function dayOf(value: string | null | undefined) {
  return asYmdPrefix(value);
}

function settlementDateFor(record: CaseRecord) {
  return (
    dayOf(record.tracker.result.settlementDate) ??
    record.tracker.disbursements.map((party) => dayOf(party.settlementDate)).find(Boolean) ??
    null
  );
}

function closingDeliverable(input: {
  id: string;
  record: CaseRecord;
  personId: string;
  metricKey: "settlement" | "disbursement";
  clientName: string | null;
  day: string;
}): PerformanceDeliverable {
  const stamp = `${input.day}T18:00:00.000Z`;
  return {
    id: input.id,
    caseId: input.record.shared.id,
    caseNumber: input.record.shared.caseNumber,
    clientNameSnapshot: input.clientName,
    deliverableType: input.metricKey,
    identityKey: input.id,
    identityLabel: input.metricKey === "settlement" ? "Settlement" : "Disbursement",
    attorneyUserId: input.personId,
    assigneeUserId: input.record.shared.paralegalId,
    identifiedAt: stamp,
    identifiedBy: null,
    workflowStatus: "done",
    requestedCompletionDate: input.day,
    plannedDate: input.day,
    completedAt: stamp,
    completionSource: "system",
    rescheduleCount: 0,
    litPersonName: null,
    hearingType: null,
    documentLabel: null,
    roundNumber: null,
    recipientLabel: null,
    docketEventId: null,
    notes: "Counted from the Case Tracker settlement sheet date.",
    cancelReason: null,
    createdAt: stamp,
    updatedAt: stamp,
  };
}

function settlementQualifies(record: CaseRecord) {
  return record.tracker.caseStage === "Settled" || (record.tracker.result.attorneyFees ?? 0) > 0;
}

/** Sheet-dated settlements and disbursements for one attorney, using the same party weights as team closings. */
export function attorneyCaseClosings(records: CaseRecord[], personId: string): AttorneyCaseClosing[] {
  const closings: AttorneyCaseClosing[] = [];

  for (const record of records) {
    if (record.shared.attorneyId !== personId) continue;
    const clientName = record.shared.clientName;
    const defaultCredit = countClientsInName(clientName);
    const settleDay = settlementDateFor(record);

    if (settleDay && settlementQualifies(record)) {
      const partyRows = record.tracker.disbursements.filter(
        (party) => dayOf(party.settlementDate) === settleDay && typeof party.weight === "number" && party.weight > 0,
      );
      if (partyRows.length > 0) {
        for (const [index, party] of partyRows.entries()) {
          const id = `case-closing:settlement:${record.shared.id}:${party.id || index}:${settleDay}`;
          closings.push({
            metricKey: "settlement",
            credit: party.weight,
            caseId: record.shared.id,
            day: settleDay,
            deliverable: closingDeliverable({
              id,
              record,
              personId,
              metricKey: "settlement",
              clientName: party.partyLabel?.trim() || clientName,
              day: settleDay,
            }),
          });
        }
      } else {
        const id = `case-closing:settlement:${record.shared.id}:${settleDay}`;
        closings.push({
          metricKey: "settlement",
          credit: defaultCredit,
          caseId: record.shared.id,
          day: settleDay,
          deliverable: closingDeliverable({
            id,
            record,
            personId,
            metricKey: "settlement",
            clientName,
            day: settleDay,
          }),
        });
      }
    }

    let disburseHit = false;
    for (const [index, party] of record.tracker.disbursements.entries()) {
      const disburseDay = dayOf(party.disburseDate);
      if (!disburseDay) continue;
      const credit = typeof party.weight === "number" && party.weight > 0 ? party.weight : defaultCredit;
      const id = `case-closing:disbursement:${record.shared.id}:${party.id || index}:${disburseDay}`;
      closings.push({
        metricKey: "disbursement",
        credit,
        caseId: record.shared.id,
        day: disburseDay,
        deliverable: closingDeliverable({
          id,
          record,
          personId,
          metricKey: "disbursement",
          clientName: party.partyLabel?.trim() || clientName,
          day: disburseDay,
        }),
      });
      disburseHit = true;
    }

    const caseDisburseDay = dayOf(record.tracker.result.disburseDate);
    if (
      !disburseHit &&
      record.tracker.disbursements.length === 0 &&
      isCaseFullyDisbursed(record.tracker.result) &&
      caseDisburseDay
    ) {
      const id = `case-closing:disbursement:${record.shared.id}:${caseDisburseDay}`;
      closings.push({
        metricKey: "disbursement",
        credit: defaultCredit,
        caseId: record.shared.id,
        day: caseDisburseDay,
        deliverable: closingDeliverable({
          id,
          record,
          personId,
          metricKey: "disbursement",
          clientName,
          day: caseDisburseDay,
        }),
      });
    }
  }

  return closings;
}

export function attorneyCaseClosingsForWeek(
  records: CaseRecord[],
  personId: string,
  weekStart: string,
) {
  return attorneyCaseClosings(records, personId).filter((closing) => isDateInWeek(closing.day, weekStart));
}

export function attorneyCaseClosingDeliverables(records: CaseRecord[], personId: string) {
  return attorneyCaseClosings(records, personId).map((closing) => closing.deliverable);
}
