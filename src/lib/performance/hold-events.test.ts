import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deliverableLooksLikeHold, titleLooksLikeHold } from "./hold-events";

describe("hold detection", () => {
  it("flags DocketFlow HOLD placeholders", () => {
    assert.equal(titleLooksLikeHold("HOLD - Depo of Juan Mora - RT"), true);
    assert.equal(titleLooksLikeHold("Deposition - HOLD Plaintiff Depo -RT"), true);
    assert.equal(titleLooksLikeHold("HOLD: Deposition (D) 1136 Adela Cienfuegos AA"), true);
  });
  it("does not flag 'hold off' notes or goals-import rows", () => {
    assert.equal(titleLooksLikeHold("Juan Ramirez depo - Hold off per RT 11/18"), false);
    assert.equal(
      deliverableLooksLikeHold({
        documentLabel: "Depo - HOLD Plaintiff",
        notes: "Depo - HOLD Plaintiff [goals-import]",
      }),
      false,
    );
  });
});
