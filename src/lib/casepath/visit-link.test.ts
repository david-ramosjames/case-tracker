import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildCasePathVisitUrl,
  casePathTarget,
  casePathTextNeedsMint,
  isMintedCasePathUrl,
  personalizeCasePathLink,
  withCasePathVisitQuery,
} from "./visit-link";

describe("CasePath visit links", () => {
  it("treats shared page URLs as mint targets and leaves tracked links alone", () => {
    assert.deepEqual(casePathTarget("https://casepath.ramosjames.com/start?lang=es"), {
      path: "/start",
      lang: "es",
    });
    assert.equal(casePathTarget("https://casepath.ramosjames.com/r/AbCdEfGhIj"), null);
    assert.equal(isMintedCasePathUrl("https://casepath.ramosjames.com/start?rid=AbCdEfGhIj"), true);
    assert.equal(isMintedCasePathUrl("https://casepath.ramosjames.com/start?lang=es"), false);
  });

  it("builds the same tracked URL CasePath mints for SMS previews", () => {
    assert.equal(withCasePathVisitQuery("/start", "en", "AbCdEfGhIj"), "/start?rid=AbCdEfGhIj");
    assert.equal(
      buildCasePathVisitUrl("/start", "es", "AbCdEfGhIj"),
      "https://casepath.ramosjames.com/start?rid=AbCdEfGhIj&lang=es",
    );
  });

  it("flags SMS bodies that still contain a shared CasePath URL", () => {
    assert.equal(
      casePathTextNeedsMint("Open https://casepath.ramosjames.com/start?lang=es today."),
      true,
    );
    assert.equal(
      casePathTextNeedsMint("Open https://casepath.ramosjames.com/start?rid=AbCdEfGhIj&lang=es today."),
      false,
    );
  });

  it("does not remint an already tracked link", async () => {
    const tracked = "https://casepath.ramosjames.com/start?rid=AbCdEfGhIj";
    assert.equal(
      await personalizeCasePathLink({ url: tracked, caseNumber: "1000", phone: "5125550100" }),
      tracked,
    );
  });
});
