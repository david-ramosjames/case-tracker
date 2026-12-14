import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findDuplicateEntry } from "./duplicate-entry";

const base = {
  caseId: "c1",
  caseNumber: "100",
  deliverableType: "demand_sent",
  hearingType: null,
  documentLabel: null,
  roundNumber: null,
  recipientLabel: null,
  litPersonName: null,
  requestedCompletionDate: "2026-12-18",
  attorneyUserId: "atty",
  assigneeUserId: "para",
  docketEventId: null,
  notes: "3P demand",
};

describe("duplicate entries", () => {
  it("rejects an entry that matches every field", () => {
    const found = findDuplicateEntry(base, [{ ...base, id: "a" }]);
    assert.equal(found?.kind, "exact");
  });

  it("flags an entry that differs only in notes", () => {
    const found = findDuplicateEntry({ ...base, notes: "updated demand note" }, [
      { ...base, id: "a" },
    ]);
    assert.equal(found?.kind, "notes");
  });

  it("allows an entry that differs in more than notes", () => {
    const found = findDuplicateEntry({ ...base, requestedCompletionDate: "2026-12-19" }, [
      { ...base, id: "a" },
    ]);
    assert.equal(found, null);
  });
});
