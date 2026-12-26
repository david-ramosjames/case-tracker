import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { previewName, rewardShelves } from "./reward-shelves";

describe("Points Store previews", () => {
  it("keeps gift values separate from point prices and paid inventory", () => {
    const shelves = rewardShelves([]);
    assert.deepEqual(shelves.map(s => s.rewards.length), [5, 5, 5]);
    const rewards = shelves.flatMap(s => s.rewards);
    assert.equal(new Set(rewards.map(previewName)).size, rewards.length);
    assert.equal(rewards.some(item => "price" in item || "id" in item), false);
    const gifts = rewards.filter(item => item.art === "gift");
    assert.deepEqual(gifts.map(item => item.amount), [25, 50, 100]);
    for (const gift of gifts) {
      assert.deepEqual(gift.options?.map(option => option.label), ["Gift card", "Charity donation"]);
    }
  });

  it("replaces only the matching gift or donation and restores the original when unlisted", () => {
    const listed = ["  Sweet   Treat ", "$25 Gift Card", "Charity donation $50", "$100 gift card", "$100 charity donation"];
    const shelves = rewardShelves(listed.map(name => ({ name })));
    const items = shelves.flatMap(s => s.rewards);
    assert.ok(!items.some(i => i.art === "cookies"));
    const rest = items.filter(item => item.art === "gift");
    assert.deepEqual(rest.map(previewName), ["$25 Charity donation", "$50 Gift card"]);
    assert.ok(rest.every(item => !item.options));
    assert.equal(rewardShelves([])[0].rewards.at(-1)?.options?.length, 2);
  });

  it("removes empty shelves without renumbering the others", () => {
    const upcoming = rewardShelves([]);
    assert.deepEqual(rewardShelves(upcoming[0].rewards.map(item => ({ name: previewName(item) }))), upcoming.slice(1));
    assert.deepEqual(rewardShelves(upcoming.flatMap(s => s.rewards)), []);
  });
});
