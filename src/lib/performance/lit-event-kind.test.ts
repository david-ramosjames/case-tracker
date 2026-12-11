import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isTrialScheduledDeliverable } from "./lit-event-kind";
import { computeFirmWeekActuals } from "./team-rollup";
import { type PerformanceDeliverable } from "./types";

function done(
  partial: Partial<PerformanceDeliverable> &
    Pick<PerformanceDeliverable, "id" | "deliverableType" | "completedAt">,
): PerformanceDeliverable {
  return {
    caseId: "c1",
    caseNumber: "100",
    clientNameSnapshot: "Client",
    identityKey: partial.id,
    identityLabel: null,
    attorneyUserId: "atty",
    assigneeUserId: "para",
    identifiedAt: "2026-12-01T00:00:00.000Z",
    identifiedBy: null,
    workflowStatus: "done",
    plannedDate: null,
    requestedCompletionDate: null,
    completionSource: "manual",
    rescheduleCount: 0,
    cancelReason: null,
    notes: null,
    docketEventId: null,
    documentLabel: null,
    litPersonName: null,
    hearingType: null,
    roundNumber: null,
    recipientLabel: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...partial,
  };
}

describe("isTrialScheduledDeliverable", () => {
  it("matches hearing_type=trial", () => {
    assert.equal(
      isTrialScheduledDeliverable({
        deliverableType: "lit_event_scheduled",
        hearingType: "trial",
        documentLabel: null,
        identityLabel: null,
      }),
      true,
    );
  });

  it("ignores depo / mediation / hearing types", () => {
    for (const hearingType of ["deposition", "mediation", "hearing"]) {
      assert.equal(
        isTrialScheduledDeliverable({
          deliverableType: "lit_event_scheduled",
          hearingType,
          documentLabel: "Trial setup",
          identityLabel: null,
        }),
        false,
      );
    }
  });

  it("falls back to title when type is blank", () => {
    assert.equal(
      isTrialScheduledDeliverable({
        deliverableType: "lit_event_scheduled",
        hearingType: null,
        documentLabel: "Trial - Norma Villalobos",
        identityLabel: null,
      }),
      true,
    );
    assert.equal(
      isTrialScheduledDeliverable({
        deliverableType: "lit_event_scheduled",
        hearingType: null,
        documentLabel: "Pre-trial conference",
        identityLabel: null,
      }),
      false,
    );
  });
});

describe("firm lit events exclude trial settings", () => {
  it("keeps trial settings out of LIT EVENTS and does not report Trials Set", () => {
    const actuals = computeFirmWeekActuals({
      weekStart: "2026-12-01",
      records: [],
      deliverables: [
        done({
          id: "d-depo",
          deliverableType: "lit_event_scheduled",
          hearingType: "deposition",
          completedAt: "2026-12-02T18:00:00.000Z",
        }),
        done({
          id: "d-med",
          deliverableType: "lit_event_scheduled",
          hearingType: "mediation",
          completedAt: "2026-12-03T18:00:00.000Z",
        }),
        done({
          id: "d-trial",
          deliverableType: "lit_event_scheduled",
          hearingType: "trial",
          completedAt: "2026-12-04T18:00:00.000Z",
        }),
      ],
    });
    assert.equal(actuals.lit_event_scheduled, 2);
    assert.equal("trial_scheduled" in actuals, false);
  });
});
