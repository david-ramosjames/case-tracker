import assert from "node:assert/strict";
import { it } from "node:test";
import { SHELF_CHEER_MS, SHELF_FLIGHT_MS, shelfRoute } from "./shelf-route";

it("keeps Laura on the ledge with her fingertip over the chosen cup on narrow and full shelves", () => {
  for (const width of [264, 344, 680, 840, 1160, 1640]) {
    const limit = Math.max(2, Math.min(6, Math.floor(width / 170)));
    for (let count = 1; count <= limit; count++) {
      const tile = width / count;
      const ledge = width < 350 ? 130 : 165;
      const cup = Math.min(ledge * .865, (tile - 12) * .92);
      for (let i = 0; i < count; i++) {
        const center = tile * (i + .5);
        const { start, end, height, facing } = shelfRoute(width, center, tile, ledge, cup);
        assert.ok(start >= height * .35 && start <= width - height * .35);
        assert.ok(end >= height * .22 && end <= width - height * .22);
        assert.ok((center - end) * facing > height * .2);
        const finger = end + height * .37 * facing;
        assert.ok(Math.abs(center - finger) < cup / 2);
      }
    }
  }
});

it("continues from the last position, including a switch of direction or a resize", () => {
  const right = shelfRoute(1200, 1100, 200, 160, 136);
  const left = shelfRoute(1200, 100, 200, 160, 136, right.end);
  assert.equal(right.facing, 1);
  assert.equal(left.facing, -1);
  assert.equal(left.start, right.end);
  assert.ok(left.steps > right.steps);
  assert.ok(shelfRoute(330, 80, 160, 132, 110, left.start).start < 330);
  assert.equal(shelfRoute(1200, 100, 200, 160, 136, left.end).steps, 0);
});

it("leaves time to point before touchdown and cheer afterward, without slowing regular shelf visits", () => {
  const route = shelfRoute(1100, 550, 220, 140, 120, undefined, true);
  assert.ok(route.steps > 0);
  assert.ok(route.duration > 440 && route.duration < SHELF_FLIGHT_MS - 570);
  assert.equal(SHELF_FLIGHT_MS + SHELF_CHEER_MS, 2780);
  const visit = shelfRoute(1100, 550, 220, 140, 120, route.start);
  assert.equal(visit.duration, visit.steps * 225);
});
