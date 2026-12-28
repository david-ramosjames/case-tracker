import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  asDateText,
  asYmdPrefix,
  chicagoWallTimeToUtcDate,
  epochMsToIso,
  isCreatedSinceLastMondayNoon,
  lastMondayNoonCt,
  ymdToUtcEpochMs,
} from "./weeks";

describe("weeks epoch helpers", () => {
  it("converts DocketFlow epoch ms to ISO / YMD", () => {
    const ms = Date.parse("2026-11-13T12:00:00.000Z");
    assert.equal(epochMsToIso(ms), "2026-11-13T12:00:00.000Z");
    assert.equal(epochMsToIso(String(ms)), "2026-11-13T12:00:00.000Z");
    assert.equal(asDateText(ms), "2026-11-13T12:00:00.000Z");
    assert.equal(asYmdPrefix(String(ms)), "2026-11-13");
  });

  it("leaves ordinary ISO strings alone", () => {
    assert.equal(asDateText("2026-11-13T12:00:00.000Z"), "2026-11-13T12:00:00.000Z");
    assert.equal(asYmdPrefix("2026-11-13T12:00:00.000Z"), "2026-11-13");
  });

  it("builds UTC midnight epoch bounds for created_at filters", () => {
    assert.equal(ymdToUtcEpochMs("2026-11-30"), Date.parse("2026-11-30T00:00:00.000Z"));
    assert.equal(ymdToUtcEpochMs("not-a-date"), null);
  });
});

describe("last Monday noon CT", () => {
  it("resolves Chicago wall noon to the correct UTC instant (CST)", () => {
    // 2026-11-30 is CST (UTC-6): noon CT = 18:00Z
    assert.equal(chicagoWallTimeToUtcDate("2026-11-30", 12, 0).toISOString(), "2026-11-30T18:00:00.000Z");
  });

  it("uses this week's Monday noon after that cutoff", () => {
    const tue = new Date("2026-12-01T20:00:00.000Z");
    assert.equal(lastMondayNoonCt(tue).toISOString(), "2026-11-30T18:00:00.000Z");
  });

  it("rolls back to prior Monday noon before Monday noon", () => {
    const monMorning = new Date("2026-11-30T17:00:00.000Z"); // 11:00 CT
    assert.equal(lastMondayNoonCt(monMorning).toISOString(), "2026-11-23T18:00:00.000Z");
  });

  it("classifies created timestamps as new vs carryover", () => {
    const now = new Date("2026-12-03T15:00:00.000Z");
    assert.equal(isCreatedSinceLastMondayNoon("2026-11-30T18:00:00.000Z", now), true);
    assert.equal(isCreatedSinceLastMondayNoon("2026-11-30T17:59:59.000Z", now), false);
    assert.equal(isCreatedSinceLastMondayNoon(null, now), false);
  });

  it("keeps the Dec 28, 2026 meeting open until 3 PM CT", () => {
    // Monday 2:00 PM CT = 20:00Z. Prior meeting remains Dec 21 noon CT.
    const afternoon = new Date("2026-12-28T20:00:00.000Z");
    assert.equal(lastMondayNoonCt(afternoon).toISOString(), "2026-12-21T18:00:00.000Z");
    const cutoff = new Date("2026-12-28T21:00:00.000Z");
    assert.equal(lastMondayNoonCt(cutoff).toISOString(), "2026-12-28T21:00:00.000Z");
  });
});
