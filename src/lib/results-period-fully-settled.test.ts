import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildResultsDisplayRows,
  recordIsFullySettled,
  resultsDisplayRowStatus,
  resultsRowWorkflow,
} from "@/lib/results-period";
import { type CaseDisbursement, type CaseRecord, type CaseStage } from "@/lib/types";

function party(
  partial: Partial<CaseDisbursement> & Pick<CaseDisbursement, "id" | "partyLabel">,
): CaseDisbursement {
  return {
    disburseDate: null,
    settlementDate: null,
    weight: 0.5,
    sheetRowKey: null,
    syncedAt: null,
    pendingRemaining: false,
    settlementAmount: null,
    attorneyFees: null,
    disburseDateLocked: false,
    settlementDateLocked: false,
    ...partial,
  };
}

function record(input: {
  caseStage: CaseStage | "Settlement";
  disbursements?: CaseDisbursement[];
  settlementDate?: string | null;
  disbursedStatus?: "Yes" | "No";
  disburseDate?: string | null;
  expectedDisbursementCount?: number;
}): CaseRecord {
  const disbursements = input.disbursements ?? [];
  return {
    shared: {
      id: "case",
      caseNumber: "1024",
      clientName: "Client",
      attorneyId: "atty",
      paralegalId: "para",
    },
    tracker: {
      caseStage: input.caseStage as CaseStage,
      result: {
        settlementDate: input.settlementDate ?? null,
        settlementAmount: null,
        disbursedStatus: input.disbursedStatus ?? "No",
        disburseDate: input.disburseDate ?? null,
      },
      disbursements,
      expectedDisbursementCount: input.expectedDisbursementCount ?? Math.max(1, disbursements.length),
      multipleDisbursementsEnabled: disbursements.length > 1,
    },
  } as CaseRecord;
}

describe("recordIsFullySettled", () => {
  it("treats Settled-stage multi-party cases as fully settled when every party has a settlement date", () => {
    assert.equal(
      recordIsFullySettled(
        record({
          caseStage: "Settled",
          settlementDate: "2026-11-06",
          disbursements: [
            party({
              id: "p1",
              partyLabel: "Mary Banda",
              settlementDate: "2026-11-06",
              pendingRemaining: true,
            }),
            party({
              id: "p2",
              partyLabel: "Jazmine Bradford",
              settlementDate: "2026-11-06",
              pendingRemaining: true,
            }),
          ],
        }),
      ),
      true,
    );
  });

  it("flags Settled-stage multi-party as partial when a co-client still lacks a settlement date (e.g. 1345)", () => {
    assert.equal(
      recordIsFullySettled(
        record({
          caseStage: "Settlement",
          settlementDate: "2026-03-27",
          expectedDisbursementCount: 2,
          disbursements: [
            party({
              id: "krystal",
              partyLabel: "Krystal Garcia",
              settlementDate: "2026-03-27",
              disburseDate: "2026-04-08",
              settlementAmount: 30000,
              attorneyFees: 10000,
            }),
            party({
              id: "eric",
              partyLabel: "Eric Cano",
              settlementDate: null,
              pendingRemaining: true,
              settlementAmount: 0,
              attorneyFees: 0,
            }),
          ],
        }),
      ),
      false,
    );
  });

  it("accepts fully disbursed multi-party cases with all settlement dates (e.g. 1394/980/1289)", () => {
    assert.equal(
      recordIsFullySettled(
        record({
          caseStage: "Settlement",
          settlementDate: "2026-02-18",
          disbursedStatus: "Yes",
          disburseDate: "2026-06-30",
          disbursements: [
            party({
              id: "p1",
              partyLabel: "Regina Parker",
              settlementDate: "2026-02-18",
              disburseDate: "2026-06-30",
            }),
            party({
              id: "p2",
              partyLabel: "Regina Parker (1P - Prove Up)",
              settlementDate: "2026-02-18",
              disburseDate: "2026-04-21",
            }),
          ],
        }),
      ),
      true,
    );
  });

  it("does not treat a settlement date as fully settled when column G kept the case off Settled (e.g. 899)", () => {
    assert.equal(
      recordIsFullySettled(
        record({
          caseStage: "Lit",
          settlementDate: "2026-05-15",
          disbursements: [
            party({
              id: "p1",
              partyLabel: "Nina Rodriguez",
              settlementDate: "2026-05-15",
              settlementAmount: 52500,
              weight: 1,
            }),
          ],
        }),
      ),
      false,
    );
  });

  it("excludes Treatment/other stages with party settlement dates (e.g. 782)", () => {
    assert.equal(
      recordIsFullySettled(
        record({
          caseStage: "Txt",
          settlementDate: "2024-04-29",
          disbursements: [
            party({ id: "bi", partyLabel: "BI", settlementDate: "2024-04-10" }),
            party({ id: "uim", partyLabel: "UIM", settlementDate: "2024-04-29" }),
          ],
        }),
      ),
      false,
    );
  });
});

describe("buildResultsDisplayRows", () => {
  it("breaks multi-claimant cases into one row per party with party client names", () => {
    const rows = buildResultsDisplayRows([
      record({
        caseStage: "Settled",
        settlementDate: "2026-11-06",
        disbursements: [
          party({
            id: "p1",
            partyLabel: "Mary Banda",
            settlementDate: "2026-11-06",
            settlementAmount: 10000,
            attorneyFees: 3000,
            pendingRemaining: true,
          }),
          party({
            id: "p2",
            partyLabel: "Jazmine Bradford",
            settlementDate: "2026-11-05",
            settlementAmount: 20000,
            attorneyFees: 6000,
            pendingRemaining: true,
          }),
        ],
      }),
    ]);

    assert.equal(rows.length, 2);
    assert.deepEqual(
      rows.map((row) => row.clientName),
      ["Mary Banda", "Jazmine Bradford"],
    );
    assert.equal(rows[0]?.settlementAmount, 10000);
    assert.equal(rows[1]?.attorneyFees, 6000);
    assert.equal(rows[0]?.partyDisbursed, false);
  });

  it("keeps a single legacy row when there are no party disbursements", () => {
    const rows = buildResultsDisplayRows([
      record({
        caseStage: "Settled",
        settlementDate: "2026-11-01",
        disbursedStatus: "No",
      }),
    ]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.clientName, "Client");
    assert.equal(rows[0]?.party, null);
  });

  it("marks already-disbursed multi-claimant parties Closed via disburse date", () => {
    const rows = buildResultsDisplayRows([
      record({
        caseStage: "Settlement",
        settlementDate: "2026-08-20",
        disbursements: [
          party({
            id: "breonna",
            partyLabel: "Breonna Bishop",
            settlementDate: "2026-08-20",
            disburseDate: "2026-10-30",
            pendingRemaining: false,
          }),
          party({
            id: "erika",
            partyLabel: "Erika Bishop",
            settlementDate: "2026-08-20",
            disburseDate: "2026-11-20",
            pendingRemaining: false,
          }),
          party({
            id: "leon",
            partyLabel: "Leon Bishop (minor)",
            settlementDate: "2026-08-20",
            disburseDate: null,
            pendingRemaining: true,
          }),
          party({
            id: "scarlet",
            partyLabel: "Scarlet Bishop (minor)",
            settlementDate: "2026-08-20",
            disburseDate: null,
            pendingRemaining: true,
          }),
        ],
      }),
    ]);
    assert.deepEqual(
      rows.map((row) => [row.clientName, resultsDisplayRowStatus(row), row.partyDisbursed]),
      [
        ["Breonna Bishop", "Closed", true],
        ["Erika Bishop", "Closed", true],
        ["Leon Bishop (minor)", "Active", false],
        ["Scarlet Bishop (minor)", "Active", false],
      ],
    );
  });
});

describe("resultsRowWorkflow", () => {
  it("keeps saved statuses on one client without changing the other", () => {
    const first = party({
      id: "one",
      partyLabel: "Client One",
      releaseStatus: "Returned",
      reductionsStatus: "Reductions Approved",
      checkStatus: "Deposited",
      closingStatus: "Signed",
      disbursementPlan: "This Week",
      disbursementStatusNote: "First client",
    });
    const second = party({
      id: "two",
      partyLabel: "Client Two",
      releaseStatus: "Sent to Client",
      reductionsStatus: "Gathering Bills",
      checkStatus: "Issued",
      closingStatus: "Drafted",
      disbursementPlan: "Next Week",
      disbursementStatusNote: "Second client",
    });
    const row = record({
      caseStage: "Settled",
      disbursements: [first, second],
    });
    row.tracker.result.releaseStatus = "Not Received";
    row.tracker.result.reductionsStatus = "Not Started";
    row.tracker.result.checkStatus = "Not Issued";
    row.tracker.result.closingStatus = "Not Drafted";
    row.tracker.result.disbursementPlan = "2+ Weeks";
    row.tracker.result.disbursementStatusNote = "Shared";

    assert.equal(resultsRowWorkflow(row, first).releaseStatus, "Returned");
    assert.equal(resultsRowWorkflow(row, second).releaseStatus, "Sent to Client");
    assert.equal(resultsRowWorkflow(row, first).disbursementPlan, "This Week");
    assert.equal(resultsRowWorkflow(row, second).disbursementPlan, "Next Week");
    assert.equal(resultsRowWorkflow(row, first).disbursementStatusNote, "First client");
    assert.equal(resultsRowWorkflow(row, second).disbursementStatusNote, "Second client");
  });
});
