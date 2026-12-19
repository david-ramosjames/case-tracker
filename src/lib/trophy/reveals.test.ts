import assert from "node:assert/strict";
import { it } from "node:test";
import { eligibleClaim, parseClaimRequest } from "./claims";
import { trophyFixture } from "./fixtures";
import { presenterLine, SAMPLES, sampleReveal, styles, surprise, type Sample } from "./reveals";
import { figure, revealWin, winKey } from "./showcase";

it("recognizes the actual award identifiers from every role and collection", () => {
  for (const role of ["paralegal", "attorney", "legal_assistant", "intake", "dual", "new"]) {
    const wall = trophyFixture(role);
    for (const collection of ["personal", "firm"] as const) {
      const keys = wall[collection].flatMap(item => winKey(item) ?? []);
      if (!keys.length) continue;
      const input = parseClaimRequest({ action: "claim", keys, collection });
      assert.ok(input);
      assert.equal(eligibleClaim(wall, input), true);
      assert.equal(eligibleClaim(wall, { ...input, collection: collection === "firm" ? "personal" : "firm" }), false);
    }
  }
});

it("rejects unearned wins, stale milestones, spoofed owners and mixed batches", () => {
  const wall = trophyFixture("paralegal");
  const keys = wall.personal.flatMap(item => winKey(item) ?? []);
  const payload = { action: "claim", collection: "personal", keys };
  const input = parseClaimRequest({ ...payload, keys: [...keys, keys[0]], user_id: "another-user" });
  assert.deepEqual(input, payload);
  assert.ok(input);
  assert.equal(eligibleClaim({ ...wall, viewerId: "manager" }, input), false);
  assert.equal(eligibleClaim(trophyFixture("new"), input), false);
  assert.equal(eligibleClaim(wall, { ...input, keys: [...keys, "paralegal-month-reviews/2026-11-01/999"] }), false);
  const firm = { ...input, collection: "firm" as const, keys: wall.firm.flatMap(item => winKey(item) ?? []) };
  assert.ok(eligibleClaim({ ...wall, viewerId: "manager" }, firm));
});

it("bounds the claim endpoint and rejects invalid collections, keys and actions", () => {
  const body = { action: "check", collection: "firm", keys: ["firm-week-reviews/2026-11-02/5"] };
  assert.deepEqual(parseClaimRequest(body), body);
  for (const keys of [[], null, {}, [1], ["a,200)"], Array(101).fill(body.keys[0])]) {
    assert.equal(parseClaimRequest({ ...body, keys }), undefined);
  }
  assert.equal(parseClaimRequest({ ...body, action: "delete" }), undefined);
  assert.equal(parseClaimRequest({ ...body, collection: "someone" }), undefined);
});

it("keeps randomized shows varied without changing trophy eligibility", () => {
  for (const previous of styles) {
    const reachable = new Set(Array.from({ length: 100 }, (_, i) => surprise(previous, () => i / 100)));
    assert.equal(reachable.size, styles.length - 1);
    assert.equal(reachable.has(previous), false);
  }
});

it("builds all previews from sample awards without a session or a database", () => {
  for (const key of Object.keys(SAMPLES) as Sample[]) {
    const items = sampleReveal(key);
    assert.equal(items.length, key === "group" ? 3 : 1);
    assert.ok(items.every(item => winKey(item) && !revealWin(item)?.holder));
  }
  assert.equal(revealWin(sampleReveal("streak")[0])?.milestone, 5);
  assert.equal(revealWin(sampleReveal("emerald")[0])?.milestone, 10);
  assert.equal(revealWin(sampleReveal("diamond")[0])?.milestone, 15);
  assert.equal(revealWin(sampleReveal("firm")[0])?.milestone, 50);
});

it("keeps the presenter’s praise specific to the win and the whole collection on a batch", () => {
  const streak = sampleReveal("streak")[0].def;
  assert.equal(new Set(styles.map(theme => presenterLine(streak, false, false, theme))).size, styles.length);
  const firm = sampleReveal("firm")[0].def;
  for (const theme of styles) {
    assert.match(presenterLine(firm, true, false, theme), /families/);
    assert.match(presenterLine(firm, true, true, theme), /team/i);
    assert.match(presenterLine(streak, false, true, theme), /collection/i);
    assert.match(presenterLine(sampleReveal("personal")[0].def, false, false, theme), /clients/i);
  }
});

it("uses the beer can for both the sample and the employee Spotlight", () => {
  const [sample] = sampleReveal("spotlight");
  const actual = trophyFixture("paralegal").personal.find(item => item.def.metric === "spotlight")!;
  assert.equal(figure(sample), "spotlight");
  assert.equal(figure(actual), "spotlight");
  assert.equal(figure({ ...actual, history: [] }), "spotlight");
  assert.equal(sample.def.id, actual.def.id);
});
