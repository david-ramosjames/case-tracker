import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { attorneyPlanDoesNotMutateCases } from "@/lib/performance/attorney-plans";
import {
  buildPairWeekRollup,
  buildWeekSeatRollup,
  findAttorneySeatPair,
  findMatchingPair,
  findParalegalSeatPair,
} from "@/lib/performance/pair-rollup";
import { pairsActiveOn } from "@/lib/performance/pairs";
import { type PerformanceDeliverable, type PerformancePair } from "@/lib/performance/types";
import { type PerformanceWeekPair } from "@/lib/performance/week-pairs";

function pair(partial: Partial<PerformancePair> & Pick<PerformancePair, "id">): PerformancePair {
  return {
    attorneyContactId: "att-1",
    paralegalContactId: "par-1",
    attorneyLabel: null,
    paralegalLabel: null,
    effectiveFrom: "2026-01-01",
    effectiveTo: null,
    sortOrder: 0,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    ...partial,
  };
}

function done(partial: Partial<PerformanceDeliverable> & Pick<PerformanceDeliverable, "id" | "deliverableType">): PerformanceDeliverable {
  return {
    caseId: "c1",
    caseNumber: "100",
    clientNameSnapshot: "Client",
    identityKey: "k",
    identityLabel: null,
    attorneyUserId: "att-1",
    assigneeUserId: "par-1",
    identifiedAt: "2026-11-01T00:00:00Z",
    identifiedBy: null,
    workflowStatus: "done",
    requestedCompletionDate: null,
    plannedDate: null,
    completedAt: "2026-11-10T15:00:00Z",
    completionSource: "manual",
    rescheduleCount: 0,
    litPersonName: null,
    hearingType: null,
    documentLabel: null,
    roundNumber: null,
    recipientLabel: null,
    docketEventId: null,
    notes: null,
    cancelReason: null,
    createdAt: "2026-11-01T00:00:00Z",
    updatedAt: "2026-11-10T15:00:00Z",
    ...partial,
  };
}

describe("performance pairs effective dating", () => {
  it("includes pairs active on the week Monday", () => {
    const rows = [
      pair({ id: "a", effectiveFrom: "2026-11-01", effectiveTo: null }),
      pair({ id: "b", attorneyContactId: "att-2", paralegalContactId: "par-2", effectiveFrom: "2026-12-01" }),
      pair({
        id: "c",
        attorneyContactId: "att-3",
        paralegalContactId: "par-3",
        effectiveFrom: "2026-01-01",
        effectiveTo: "2026-10-31",
      }),
    ];
    const active = pairsActiveOn(rows, "2026-11-09");
    assert.deepEqual(
      active.map((p) => p.id),
      ["a"],
    );
  });
});

describe("pair week rollup", () => {
  it("credits paralegal metrics to the paralegal seat even when attorney differs", () => {
    const pairs = [pair({ id: "p1" }), pair({ id: "p2", attorneyContactId: "att-2", paralegalContactId: "par-2" })];
    const deliverables = [
      done({ id: "d1", deliverableType: "demand_sent" }),
      done({ id: "d2", deliverableType: "lawsuit_filed" }),
      done({ id: "d3", deliverableType: "discovery_responses" }),
      done({ id: "d4", deliverableType: "lit_event_scheduled" }),
      // Same paralegal, different attorney — still counts on Adrian's seat.
      done({
        id: "d5",
        deliverableType: "demand_sent",
        attorneyUserId: "att-2",
        assigneeUserId: "par-1",
      }),
      done({
        id: "d6",
        deliverableType: "demand_sent",
        attorneyUserId: "att-2",
        assigneeUserId: "par-2",
        completedAt: "2026-11-12T12:00:00Z",
      }),
    ];
    const rows = buildPairWeekRollup({
      weekStart: "2026-11-09",
      pairs,
      deliverables,
      nameById: new Map([
        ["att-1", "Jesus"],
        ["par-1", "Adrian"],
        ["att-2", "Erin"],
        ["par-2", "Mike"],
      ]),
    });
    assert.equal(rows.length, 2);
    const adrian = rows.find((r) => r.pairId === "p1")!;
    assert.equal(adrian.label, "Jesus / Adrian");
    assert.equal(adrian.counts.demand_sent, 2);
    assert.equal(adrian.counts.lawsuit_filed, 1);
    assert.equal(adrian.counts.discovery_responses, 1);
    assert.equal(adrian.counts.lit_event_scheduled, 1);
    assert.equal(adrian.isVacant, false);
    const mike = rows.find((r) => r.pairId === "p2")!;
    assert.equal(mike.counts.demand_sent, 1);
    assert.equal(mike.counts.lawsuit_filed, 0);
  });

  it("counts attorney lit completed and closings on the pair", () => {
    const pairs = [pair({ id: "p1" })];
    const deliverables = [
      done({ id: "d1", deliverableType: "deposition" }),
      done({ id: "d2", deliverableType: "mediation" }),
      done({ id: "d3", deliverableType: "hearing" }),
      done({ id: "d4", deliverableType: "settlement" }),
      done({ id: "d5", deliverableType: "disbursement" }),
      done({ id: "d6", deliverableType: "disengagement" }),
    ];
    const [row] = buildPairWeekRollup({
      weekStart: "2026-11-09",
      pairs,
      deliverables,
      nameById: new Map([
        ["att-1", "Jesus"],
        ["par-1", "Adrian"],
      ]),
    });
    assert.equal(row.counts.deposition, 1);
    assert.equal(row.counts.mediation, 1);
    assert.equal(row.counts.hearing, 1);
    assert.equal(row.attorneyLitTotal, 3);
    assert.equal(row.counts.settlement, 1);
    assert.equal(row.counts.disbursement, 1);
    assert.equal(row.counts.disengagement, 1);
  });

  it("credits attorney lit to the attorney seat when case paralegal differs", () => {
    const pairs = [
      pair({ id: "ryan-aivet", attorneyContactId: "att-ryan", paralegalContactId: "par-aivet" }),
      pair({ id: "mike-daya", attorneyContactId: "att-mike", paralegalContactId: "par-daya" }),
    ];
    const deliverables = [
      done({
        id: "alejo",
        deliverableType: "deposition",
        attorneyUserId: "att-ryan",
        assigneeUserId: "par-aivet",
        completedAt: "2026-12-01T15:00:00Z",
      }),
      done({
        id: "parker",
        deliverableType: "deposition",
        attorneyUserId: "att-ryan",
        assigneeUserId: "par-jorge",
        completedAt: "2026-12-01T16:00:00Z",
      }),
      done({
        id: "valdivia",
        deliverableType: "hearing",
        attorneyUserId: "att-ryan",
        assigneeUserId: "par-adrian",
        completedAt: "2026-12-02T16:00:00Z",
      }),
      done({
        id: "dwop",
        deliverableType: "hearing",
        attorneyUserId: "att-mike",
        assigneeUserId: "par-aivet",
        completedAt: "2026-12-04T16:00:00Z",
      }),
      done({
        id: "salazar",
        deliverableType: "deposition",
        attorneyUserId: "att-mike",
        assigneeUserId: "par-jorge",
        completedAt: "2026-12-04T17:00:00Z",
      }),
      // Paralegal with no seat in this week — demand is not forced onto Ryan's pair.
      done({
        id: "demand-mismatch",
        deliverableType: "demand_sent",
        attorneyUserId: "att-ryan",
        assigneeUserId: "par-adrian",
        completedAt: "2026-12-03T12:00:00Z",
      }),
    ];
    const rows = buildPairWeekRollup({
      weekStart: "2026-11-30",
      pairs,
      deliverables,
      nameById: new Map([
        ["att-ryan", "Ryan"],
        ["par-aivet", "Aivet"],
        ["att-mike", "Mike"],
        ["par-daya", "Daya"],
      ]),
    });
    const ryan = rows.find((r) => r.pairId === "ryan-aivet")!;
    const mike = rows.find((r) => r.pairId === "mike-daya")!;
    assert.equal(ryan.counts.deposition, 2);
    assert.equal(ryan.counts.hearing, 1);
    assert.equal(ryan.attorneyLitTotal, 3);
    assert.equal(ryan.counts.demand_sent, 0);
    assert.equal(mike.counts.deposition, 1);
    assert.equal(mike.counts.hearing, 1);
    assert.equal(mike.attorneyLitTotal, 2);
  });

  it("credits paralegal board metrics to the paralegal seat when case attorney differs", () => {
    const pairs = [
      pair({ id: "adrian-jesus", attorneyContactId: "att-jesus", paralegalContactId: "par-adrian" }),
      pair({ id: "aivet-ryan", attorneyContactId: "att-ryan", paralegalContactId: "par-aivet" }),
      pair({ id: "jorge-erin", attorneyContactId: "att-erin", paralegalContactId: "par-jorge" }),
    ];
    const deliverables = [
      done({
        id: "adrian-disc-ryan-case",
        deliverableType: "discovery_responses",
        attorneyUserId: "att-ryan",
        assigneeUserId: "par-adrian",
        completedAt: "2026-12-02T12:00:00Z",
      }),
      done({
        id: "adrian-lit-ryan-case",
        deliverableType: "lit_event_scheduled",
        attorneyUserId: "att-ryan",
        assigneeUserId: "par-adrian",
        completedAt: "2026-12-02T13:00:00Z",
      }),
      done({
        id: "aivet-lawsuit-mike-case",
        deliverableType: "lawsuit_filed",
        attorneyUserId: "att-mike",
        assigneeUserId: "par-aivet",
        completedAt: "2026-12-03T12:00:00Z",
      }),
      done({
        id: "jorge-demand-ryan-case",
        deliverableType: "demand_sent",
        attorneyUserId: "att-ryan",
        assigneeUserId: "par-jorge",
        completedAt: "2026-12-04T12:00:00Z",
      }),
    ];
    const rows = buildPairWeekRollup({
      weekStart: "2026-11-30",
      pairs,
      deliverables,
      nameById: new Map([
        ["att-jesus", "Jesus"],
        ["par-adrian", "Adrian"],
        ["att-ryan", "Ryan"],
        ["par-aivet", "Aivet"],
        ["att-erin", "Erin"],
        ["par-jorge", "Jorge"],
      ]),
    });
    assert.equal(rows.find((r) => r.pairId === "adrian-jesus")!.counts.discovery_responses, 1);
    assert.equal(rows.find((r) => r.pairId === "adrian-jesus")!.counts.lit_event_scheduled, 1);
    assert.equal(rows.find((r) => r.pairId === "aivet-ryan")!.counts.lawsuit_filed, 1);
    assert.equal(rows.find((r) => r.pairId === "jorge-erin")!.counts.demand_sent, 1);
  });

  it("week seats credit attorney lit by attorney even when import metrics are absent", () => {
    const weekPairs: PerformanceWeekPair[] = [
      {
        id: "seat-ryan",
        weekStart: "2026-11-30",
        seatIndex: 0,
        attorneyContactId: "att-ryan",
        paralegalContactId: "par-aivet",
        attorneyLabel: null,
        paralegalLabel: null,
        isVacant: false,
      },
    ];
    const rows = buildWeekSeatRollup({
      weekStart: "2026-11-30",
      weekPairs,
      metrics: [],
      deliverables: [
        done({
          id: "cross-para",
          deliverableType: "deposition",
          attorneyUserId: "att-ryan",
          assigneeUserId: "par-jorge",
          completedAt: "2026-12-01T12:00:00Z",
        }),
      ],
      nameById: new Map([
        ["att-ryan", "Ryan"],
        ["par-aivet", "Aivet"],
      ]),
    });
    assert.equal(rows[0]?.counts.deposition, 1);
    assert.equal(rows[0]?.attorneyLitTotal, 1);
    assert.equal(rows[0]?.countsSource, "live");
  });

  it("findMatchingPair requires both sides", () => {
    const pairs = [pair({ id: "p1" })];
    assert.equal(findMatchingPair(pairs, "att-1", "par-1")?.id, "p1");
    assert.equal(findMatchingPair(pairs, "att-1", null), null);
    assert.equal(findMatchingPair(pairs, "att-9", "par-1"), null);
    assert.equal(findAttorneySeatPair(pairs, "att-1")?.id, "p1");
    assert.equal(findAttorneySeatPair(pairs, null), null);
    assert.equal(findParalegalSeatPair(pairs, "par-1")?.id, "p1");
    assert.equal(findParalegalSeatPair(pairs, null), null);
  });
});

describe("attorney plan isolation", () => {
  it("plan helpers do not claim case mutation", () => {
    assert.equal(attorneyPlanDoesNotMutateCases(), true);
  });
});
