import assert from "node:assert/strict";
import { it } from "node:test";
import { canManageTrophyAwards, canViewSubmissionHistory } from "./access";
import { uniqueContact } from "./staff";
import { historyQuery, historyUrl, olderHistoryQuery, submissionStatus, submissionTime, type Submission } from "./submissions";

it("restricts cross-week submission history to admins while keeping manager entry access", () => {
  for (const role of ["admin", "super_admin"] as const) assert.equal(canViewSubmissionHistory(role), true);
  for (const role of ["manager", "paralegal_manager"] as const) {
    assert.equal(canManageTrophyAwards(role), true);
    assert.equal(canViewSubmissionHistory(role), false);
  }
  for (const role of [null, "attorney", "legal_assistant", "paralegal"] as const)
    assert.equal(canViewSubmissionHistory(role), false);
});

it("links a listed administrator with no trophy role using the signed-in email", () => {
  const actor = { id: "admin", email: "ADMIN@example.test", name: "Admin", role: "other" };
  assert.equal(uniqueContact([actor], "email", "admin@example.test"), "admin");
  assert.equal(uniqueContact([actor, { ...actor, id: "second" }], "email", "admin@example.test"), undefined);
});

it("keeps week selection when paging the history and bounds invalid inputs", () => {
  assert.deepEqual(historyQuery("review", "2"), { filter: "review", number: 2, from: 10, to: 19 });
  assert.deepEqual(historyQuery("bad", "-1"), historyQuery());
  assert.deepEqual(historyQuery("all", "9999999999999"), historyQuery());
  assert.equal(historyUrl("2026-12-21", "spotlight", 3), "/trophy/admin?week=2026-12-21&history=spotlight&page=3");
});

it("loads older entries across all weeks without moving the start of the list as new awards arrive", () => {
  const through = "2026-12-28T23:58:27.123456+00:00";
  const params = new URLSearchParams({ history: "review", page: "2", through, week: "2026-12-07" });
  assert.deepEqual(olderHistoryQuery(params), { ...historyQuery("review", "2"), through });
  params.delete("history");
  params.set("page", "3");
  assert.deepEqual(olderHistoryQuery(params), { ...historyQuery("all", "3"), through });
  for (const page of ["1", "0", "-2", "garbage"]) {
    assert.equal(olderHistoryQuery(new URLSearchParams({ page, through })), null);
  }
  assert.equal(olderHistoryQuery(new URLSearchParams({ page: "2" })), null);
  assert.equal(olderHistoryQuery(new URLSearchParams({ page: "2", through: "invalid" })), null);
});

it("shows the Central submission day and distinguishes a live award from an open week", () => {
  const row: Submission = {
    id: 1, kind: "review", action: "imported", week_start: "2026-12-28", reviewed_on: "2026-12-28",
    occurred_at: "2026-12-29T00:02:21.605Z", submitted_by: null, recipients: ["Team member"], case_number: "TEST", status: "open",
  };
  assert.match(submissionTime(row.occurred_at), /Dec 28, 2026.*6:02.*PM/);
  assert.match(submissionTime("2026-07-01T14:00:00Z"), /9:00.*AM/);
  assert.equal(submissionStatus(row).label, "Week open");
  assert.equal(submissionStatus({ ...row, status: "live", kind: "spotlight" }).label, "Live");
  assert.equal(submissionStatus({ ...row, status: "check" }).label, "Check credit");
  assert.equal(submissionStatus({ ...row, status: "superseded" }).label, "Earlier version");
  assert.equal(submissionStatus({ ...row, status: "removed" }).label, "Removed");
});
