import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPairClosingsFromCases, OTHER_CLOSING_PAIR_ID } from "./closings-from-cases";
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
  attorneyName?: string;
  paralegalId: string;
  clientName?: string;
  settlementDate?: string | null;
  disburseDate?: string | null;
  caseStage?: "Settled" | "Lit";
  weights?: Array<{ label: string; weight: number; settlementDate?: string; disburseDate?: string | null }>;
}): CaseRecord {
  const weights = partial.weights ?? [];
  const settlementDate = partial.settlementDate ?? null;
  return {
    shared: {
      id: partial.id,
      caseNumber: partial.caseNumber,
      clientName: partial.clientName ?? "Client",
      attorneyId: partial.attorneyId,
      paralegalId: partial.paralegalId,
    },
    attorney: { id: partial.attorneyId, name: partial.attorneyName ?? "Attorney" },
    tracker: {
      caseStage: partial.caseStage ?? "Settled",
      result: {
        settlementDate,
        attorneyFees: 0,
        disbursedStatus: partial.disburseDate ? "Yes" : "No",
        disburseDate: partial.disburseDate ?? null,
      },
      disbursements: weights.map((w, i) => ({
        id: `d-${i}`,
        partyLabel: w.label,
        weight: w.weight,
        settlementDate: w.settlementDate ?? settlementDate,
        disburseDate: w.disburseDate !== undefined ? w.disburseDate : partial.disburseDate ?? null,
      })),
    },
  } as CaseRecord;
}

describe("buildPairClosingsFromCases", () => {
  it("credits two 0.5 party weights as 1.0 and lists each party in the drilldown", () => {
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
    const rows = result.details.find((d) => d.pairId === "seat-mike")?.settlements ?? [];
    assert.equal(rows.length, 2);
    assert.deepEqual(
      rows.map((r) => ({ clientName: r.clientName, credit: r.credit })),
      [
        { clientName: "Maria Mireles", credit: 0.5 },
        { clientName: "Edgar Zuniga", credit: 0.5 },
      ],
    );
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
    const rows = result.details.find((d) => d.pairId === "seat-mike")?.settlements ?? [];
    assert.equal(rows.length, 2);
    assert.match(rows[0]?.note ?? "", /attorney week seat/i);
  });

  it("puts inactive-attorney disbursements in Other for firm/closings", () => {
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
          id: "c1570",
          caseNumber: "1570",
          attorneyId: "travis",
          attorneyName: "Travis Witherspoon",
          paralegalId: "daya",
          clientName: "Mara Hernandez Etal",
          settlementDate: "2026-08-12",
          disburseDate: "2026-12-02",
          weights: [{ label: "Mara Hernandez", weight: 0.5, settlementDate: "2026-08-12", disburseDate: "2026-12-02" }],
        }),
      ],
    });

    assert.equal(result.byPairId["seat-mike"]?.disbursement, 0);
    assert.equal(result.other.disbursement, 0.5);
    assert.equal(result.other.disbursements.length, 1);
    assert.equal(result.other.disbursements[0]?.caseNumber, "1570");
    assert.equal(result.other.disbursements[0]?.credit, 0.5);
    assert.match(result.other.disbursements[0]?.note ?? "", /Travis Witherspoon/i);
    assert.equal(OTHER_CLOSING_PAIR_ID, "__closings_other__");
  });
});
