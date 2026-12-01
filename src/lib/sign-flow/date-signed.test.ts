import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveEffectiveDateSigned } from "@/lib/sign-flow/date-signed";

describe("resolveEffectiveDateSigned", () => {
  it("prefers Sign Flow signature over override and created_at", () => {
    assert.equal(
      resolveEffectiveDateSigned({
        signFlowDate: "2026-11-15",
        override: "2026-12-01",
        createdAt: "2026-12-02T18:00:00.000Z",
      }),
      "2026-11-15",
    );
  });

  it("falls back to override then DocketFlow created_at", () => {
    assert.equal(
      resolveEffectiveDateSigned({
        signFlowDate: null,
        override: "2026-11-20",
        createdAt: "2026-12-01T12:00:00.000Z",
      }),
      "2026-11-20",
    );
    assert.equal(
      resolveEffectiveDateSigned({
        signFlowDate: null,
        override: null,
        createdAt: "2026-12-01T12:00:00.000Z",
      }),
      "2026-12-01",
    );
  });
});
