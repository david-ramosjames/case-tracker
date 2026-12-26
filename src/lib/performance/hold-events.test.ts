import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  deliverableLooksLikeHold,
  releasedHoldDocketEventIds,
  titleLooksLikeHold,
} from "./hold-events";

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
  it("reopens a dismissed HOLD after the calendar title drops HOLD", () => {
    const released = releasedHoldDocketEventIds(
      [
        {
          workflowStatus: "cancelled",
          docketEventId: "ev-hold",
          documentLabel: "HOLD - Dr. Dreiss Deposition - RT",
          identityLabel: "HOLD - Dr. Dreiss Deposition - RT",
        },
      ],
      [{ id: "ev-hold", title: "Dr. Dreiss Deposition - RT" }],
    );
    assert.equal(released.has("ev-hold"), true);
  });
  it("keeps a HOLD dismissal while the title is still a HOLD", () => {
    const released = releasedHoldDocketEventIds(
      [
        {
          workflowStatus: "cancelled",
          docketEventId: "ev-hold",
          documentLabel: "HOLD - Dr. Dreiss Deposition - RT",
        },
      ],
      [{ id: "ev-hold", title: "HOLD - Dr. Dreiss Deposition - RT" }],
    );
    assert.equal(released.has("ev-hold"), false);
  });
});
