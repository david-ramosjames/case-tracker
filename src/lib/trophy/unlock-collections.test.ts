import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyUnlockLadder,
  featuredCopy,
  ladderTargets,
  periodSortKey,
  sortWinsByPeriodDesc,
  unlockStateForTarget,
  UNLOCK_LADDERS,
} from "@/lib/trophy/unlock-collections";

function teamSignedLadder() {
  return UNLOCK_LADDERS.find((row) => row.collectionKey === "signed|month|team")!;
}

function demandsLadder() {
  return UNLOCK_LADDERS.find((row) => row.collectionKey === "demands|month|personal")!;
}

describe("unlock collections", () => {
  it("builds every-five targets from the configured start", () => {
    assert.deepEqual(ladderTargets(demandsLadder(), 0).slice(0, 4), [10, 15, 20, 25]);
    assert.deepEqual(ladderTargets(teamSignedLadder(), 0).slice(0, 4), [40, 45, 50, 55]);
    const fiveStar = UNLOCK_LADDERS.find((row) => row.collectionKey === "five-star-reviews|month|personal")!;
    assert.deepEqual(ladderTargets(fiveStar, 0).slice(0, 4), [5, 10, 15, 20]);
  });

  it("unlocks exactly at threshold and keeps the tier earned after", () => {
    const ladder = teamSignedLadder();
    for (const count of [44, 45, 46]) {
      const states: Record<string, ReturnType<typeof unlockStateForTarget>> = {};
      applyUnlockLadder(states, ladder, count);
      assert.equal(states[ladder.awardId(40)]?.earned, count >= 40);
      assert.equal(states[ladder.awardId(45)]?.earned, count >= 45);
      assert.equal(states[ladder.awardId(50)]?.earned, count >= 50);
      if (count === 44) {
        assert.match(states[ladder.awardId(45)]!.detail, /1 to go/);
      }
      if (count === 45 || count === 46) {
        assert.equal(states[ladder.awardId(45)]!.earned, true);
        assert.match(states[ladder.awardId(50)]!.detail, /5 to go|4 to go/);
      }
    }
  });

  it("credits every crossed tier on a multi-tier jump", () => {
    const ladder = demandsLadder();
    const states: Record<string, ReturnType<typeof unlockStateForTarget>> = {};
    applyUnlockLadder(states, ladder, 21);
    assert.equal(states[ladder.awardId(10)]?.earned, true);
    assert.equal(states[ladder.awardId(15)]?.earned, true);
    assert.equal(states[ladder.awardId(20)]?.earned, true);
    assert.equal(states[ladder.awardId(25)]?.earned, false);
    assert.match(states[ladder.awardId(25)]!.detail, /4 to go/);
  });

  it("is idempotent across repeat syncs", () => {
    const ladder = demandsLadder();
    const first: Record<string, ReturnType<typeof unlockStateForTarget>> = {};
    const second: Record<string, ReturnType<typeof unlockStateForTarget>> = {};
    applyUnlockLadder(first, ladder, 21);
    applyUnlockLadder(second, ladder, 21);
    assert.deepEqual(first, second);
  });

  it("resets progress language for a fresh period while history keeps prior wins", () => {
    const ladder = demandsLadder();
    const prior: Record<string, ReturnType<typeof unlockStateForTarget>> = {};
    applyUnlockLadder(prior, ladder, 18);
    assert.equal(prior[ladder.awardId(15)]?.earned, true);

    const fresh: Record<string, ReturnType<typeof unlockStateForTarget>> = {};
    applyUnlockLadder(fresh, ladder, 0);
    assert.equal(fresh[ladder.awardId(10)]?.earned, false);
    assert.match(fresh[ladder.awardId(10)]!.detail, /0 of 10/);

    const wins = sortWinsByPeriodDesc([
      { periodLabel: "Sep 2026", periodStart: "2026-09", awardId: "a", title: "t", value: "1" },
      { periodLabel: "Nov 2026", periodStart: "2026-11", awardId: "b", title: "t", value: "1" },
      { periodLabel: "Aug 2026", periodStart: "2026-08", awardId: "c", title: "t", value: "1" },
    ]);
    assert.deepEqual(
      wins.map((row) => row.periodLabel),
      ["Nov 2026", "Sep 2026", "Aug 2026"],
    );
    assert.equal(periodSortKey("November 2025"), "2025-11");
  });

  it("shortens featured copy for demands progress", () => {
    const copy = featuredCopy({
      title: "Demands sent",
      noun: "demands",
      period: "this month",
      current: 9,
      target: 10,
      mode: "next",
    });
    assert.equal(copy.headline, "Demands sent");
    assert.equal(copy.progress, "9 / 10 this month");
    assert.equal(copy.line, "1 more to earn the 10+ trophy");
  });

  it("dedupes shared personal five-star shelves by collection key", () => {
    const key = "five-star-reviews|month|personal";
    const matches = UNLOCK_LADDERS.filter((row) => row.collectionKey === key);
    assert.equal(matches.length, 1);
    assert.equal(matches[0]!.awardId(5), "ind-unlock-5star-5");
  });
});
