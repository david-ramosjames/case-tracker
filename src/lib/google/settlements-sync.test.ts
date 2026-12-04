import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSettlementCasePayloads,
  parseSettlementSheetRows,
  parseSheetDisbursementWeight,
} from "./settlements-sync";

describe("parseSheetDisbursementWeight", () => {
  it("reads column B credits like 0.5", () => {
    assert.equal(parseSheetDisbursementWeight("0.5"), 0.5);
    assert.equal(parseSheetDisbursementWeight("1"), 1);
    assert.equal(parseSheetDisbursementWeight(""), null);
    assert.equal(parseSheetDisbursementWeight("  "), null);
  });
});

describe("parseSettlementSheetRows weight", () => {
  it("keeps sheet column B as party weight even when the row is already disbursed", () => {
    const rows = [
      [
        "A",
        "Count of Disbursements",
        "Case #",
        "Client",
        "E",
        "F",
        "Full Settlement",
        "Settlement Date",
        "I",
        "Gross Settlement",
        "Net Attorney Fees",
        ...Array.from({ length: 14 }, () => ""),
        "Date Disbursed",
      ],
      [
        "",
        "0.5",
        "1570",
        "Mara Hernandez",
        "",
        "",
        "Y",
        "8/12/2026",
        "",
        "$100,000",
        "$40,000",
        ...Array.from({ length: 14 }, () => ""),
        "12/2/2026",
      ],
    ];

    const parsed = parseSettlementSheetRows(rows, "sheet");
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0]?.weight, 0.5);
    assert.equal(parsed[0]?.pendingRemaining, false);

    const payloads = buildSettlementCasePayloads(parsed);
    assert.equal(payloads[0]?.disbursements[0]?.weight, 0.5);
  });
});
