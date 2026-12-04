import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPairClosingsFromCases } from "./closings-from-cases";
import { type PerformanceWeekPair } from "./week-pair-types";
import { type CaseRecord } from "@/lib/types";

function pair(partial: Partial<PerformanceWeekPair> & Pick<PerformanceWeekPair, "id">): PerformanceWeekPair {
  return {
    weekStart: "2026-11-30",
    seatIndex: 0,
    paralegalContactId: null,
    attorneyContactId: null,
    paralegalLabel: null,
    attorneyLabel: null,
    isVacant: false,
    ...partial,
  };
}

function settledCase(partial: {
  id: string;
  caseNumber: string;
  attorneyId: string;
  paralegalId: string;
  clientName?: string;
  settlementDate: string;
  weights?: Array<{ label: string; weight: number }>;
}): CaseRecord {
  const weights = partial.weights ?? [];
  return {
    shared: {
      id: partial.id,
      caseNumber: partial.caseNumber,
      clientName: partial.clientName ?? "Client",
      attorneyId: partial.attorneyId,
      paralegalId: partial.paralegalId,
    },
    tracker: {
      caseStage: "Settled",
      result: {
        settlementDate: partial.settlementDate,
        attorneyFees: 0,
        disbursedStatus: "No",
        disburseDate: null,
      },
      disbursements: weights.map((w, i) => ({
        id: `d-${i}`,
        partyLabel: w.label,
        weight: w.weight,
        settlementDate: partial.settlementDate,
        disburseDate: null,
      })),
    },
  } as CaseRecord;
}

describe("buildPairClosingsFromCases", () => {
  it("credits two 0.5 party weights as 1.0 settlement", () => {
    const mikeDaya = pair({
      id: "seat-mike",
      attorneyContactId: "mike",
      paralegalContactId: "daya",
      attorneyLabel: "Mike",
      paralegalLabel: "Daya",
    });
    const result = buildPairClosingsFromCases({
      weekStart: "2026-11-30",
      weekPairs: [mikeDaya],
      records: [
        settledCase({
          id: "c1558",
          caseNumber: "1558",
          attorneyId: "mike",
          paralegalId: "daya",
          settlementDate: "2026-12-03",
          weights: [
            { label: "Maria Mireles", weight: 0.5 },
            { label: "Edgar Zuniga", weight: 0.5 },
          ],
        }),
      ],
    });
    assert.equal(result.byPairId["seat-mike"]?.settlement, 1);
  });

  it("falls back to attorney week seat when case paralegal differs from the board pair", () => {
    const mikeDaya = pair({
      id: "seat-mike",
      attorneyContactId: "mike",
      paralegalContactId: "daya",
      attorneyLabel: "Mike",
      paralegalLabel: "Daya",
    });
    const erinJorge = pair({
      id: "seat-erin",
      attorneyContactId: "erin",
      paralegalContactId: "jorge",
      attorneyLabel: "Erin",
      paralegalLabel: "Jorge",
    });
    const result = buildPairClosingsFromCases({
      weekStart: "2026-11-30",
      weekPairs: [mikeDaya, erinJorge],
      records: [
        settledCase({
          id: "c1558",
          caseNumber: "1558",
          attorneyId: "mike",
          paralegalId: "jorge",
          settlementDate: "2026-12-03",
          weights: [
            { label: "Maria Mireles", weight: 0.5 },
            { label: "Edgar Zuniga", weight: 0.5 },
          ],
        }),
      ],
    });

    assert.equal(result.byPairId["seat-mike"]?.settlement, 1);
    assert.equal(result.byPairId["seat-erin"]?.settlement, 0);
    assert.match(
      result.details.find((d) => d.pairId === "seat-mike")?.settlements[0]?.note ?? "",
      /attorney week seat/i,
    );
  });
});
