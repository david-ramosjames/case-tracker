import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildFilteredCaseTableCsv, sumFilteredCaseValues } from "./filtered-case-totals";
import { type CaseRecord } from "@/lib/types";

function record(partial: {
  caseNumber: string;
  minimumValue?: number | null;
  policyLimits?: number | null;
  caseStage?: "Txt" | "Lit";
  referralFee?: number | null;
  estimatedFeeValue?: number | null;
}): CaseRecord {
  return {
    shared: {
      id: partial.caseNumber,
      caseNumber: partial.caseNumber,
      clientName: "Client",
      caseType: "MVA",
      dateSigned: "2026-01-01",
      dateOfIncident: "2025-12-01",
    },
    attorney: { name: "Attorney" },
    paralegal: { name: "Paralegal" },
    legalAssistant: null,
    tracker: {
      caseStage: partial.caseStage ?? "Txt",
      minimumValue: partial.minimumValue ?? null,
      policyLimits: partial.policyLimits ?? null,
      referralFee: partial.referralFee ?? null,
      estimatedFeeValue: partial.estimatedFeeValue ?? null,
      expectedLitigation: null,
      liability: null,
      targetResolutionQuarter: null,
      caseSize: null,
      policyCoverage: null,
      result: {},
    },
  } as unknown as CaseRecord;
}

describe("filtered case totals", () => {
  it("adds minimum value and policy limits for the filtered rows only", () => {
    const totals = sumFilteredCaseValues([
      record({ caseNumber: "1", minimumValue: 1000, policyLimits: 25000 }),
      record({ caseNumber: "2", minimumValue: null, policyLimits: 50000 }),
      record({ caseNumber: "3", minimumValue: 500, policyLimits: null }),
    ]);
    assert.equal(totals.caseCount, 3);
    assert.equal(totals.minimumValue, 1500);
    assert.equal(totals.minimumValueCount, 2);
    assert.equal(totals.policyLimits, 75000);
    assert.equal(totals.policyLimitsCount, 2);
    assert.equal(totals.expectedFees, 500);
    assert.equal(totals.expectedFeesCount, 2);
  });

  it("exports the filtered table rows", () => {
    const csv = buildFilteredCaseTableCsv([
      record({ caseNumber: "1170", minimumValue: 1000, policyLimits: 25000 }),
    ]);
    assert.match(csv, /Case #/);
    assert.match(csv, /Expected fees/);
    assert.match(csv, /1170/);
    assert.match(csv, /1000/);
    assert.match(csv, /333/);
    assert.match(csv, /25000/);
  });

  it("calculates expected fees from minimum value, stage, and referral fee", () => {
    const csv = buildFilteredCaseTableCsv([
      record({ caseNumber: "1", caseStage: "Lit", minimumValue: 30000, referralFee: 50 }),
      record({ caseNumber: "2", minimumValue: null, estimatedFeeValue: 999 }),
    ]);
    const lines = csv.trim().split(/\r?\n/);
    assert.equal(lines[1]?.split(",")[16], "6000");
    assert.equal(lines[2]?.split(",")[16], "999");
  });
});
