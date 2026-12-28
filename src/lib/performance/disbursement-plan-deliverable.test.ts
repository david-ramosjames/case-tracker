import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { disbursementPlanForExpectedDate } from "./disbursement-plan-deliverable";

describe("disbursementPlanForExpectedDate", () => {
  it("keeps a day in the current week on This Week", () => {
    assert.equal(disbursementPlanForExpectedDate("2026-12-30", "2026-12-28"), "This Week");
    assert.equal(disbursementPlanForExpectedDate("2027-01-03", "2026-12-28"), "This Week");
  });

  it("moves a day in the following week to Next Week", () => {
    assert.equal(disbursementPlanForExpectedDate("2027-01-04", "2026-12-28"), "Next Week");
    assert.equal(disbursementPlanForExpectedDate("2027-01-10", "2026-12-28"), "Next Week");
  });

  it("moves a later day to 2+ Weeks", () => {
    assert.equal(disbursementPlanForExpectedDate("2027-01-11", "2026-12-28"), "2+ Weeks");
  });
});
