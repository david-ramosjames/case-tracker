import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { asDateText, asYmdPrefix, epochMsToIso, ymdToUtcEpochMs } from "./weeks";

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
