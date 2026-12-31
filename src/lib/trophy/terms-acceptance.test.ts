import assert from "node:assert/strict";
import { it } from "node:test";
import { acceptanceRecord, termsRevision } from "./terms-acceptance";
import { rewardsTerms } from "./rewards-terms";

const viewer = { id: "a", name: "Jamie", email: "jamie@example.test", avatarInitials: "J", role: null };
const revision = termsRevision(viewer.id);

it("requires an explicit checkbox selection for the signed-in account and current copy", () => {
  for (const accepted of [null, false, 1, "true", undefined]) {
    assert.equal(acceptanceRecord(viewer, { accepted, revision }), undefined);
  }
  assert.equal(acceptanceRecord(viewer, { accepted: true, revision: "old" }), undefined);
  assert.equal(acceptanceRecord({ ...viewer, id: "b" }, { accepted: true, revision }), undefined);
  assert.equal(acceptanceRecord(viewer, null), undefined);
});

it("uses only the server session and document, leaving the timestamp to the database", () => {
  const row = acceptanceRecord(viewer, { accepted: true, revision, user_id: "b", email: "b@example.test",
    accepted_at: "2000-01-01", terms_version: "999", terms_snapshot: {} });
  assert.deepEqual(row, {
    user_id: viewer.id, display_name: viewer.name, email: viewer.email,
    terms_version: rewardsTerms.version, terms_snapshot: rewardsTerms,
  });
});
