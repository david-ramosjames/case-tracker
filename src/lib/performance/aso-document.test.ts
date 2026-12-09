import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { documentLooksLikeAsoImport } from "./aso-document";

describe("documentLooksLikeAsoImport", () => {
  it("matches ASO / Agreed Scheduling Order filenames", () => {
    assert.equal(documentLooksLikeAsoImport("ASO - Garcia.pdf"), true);
    assert.equal(documentLooksLikeAsoImport("Agreed Scheduling Order - 1241.docx"), true);
    assert.equal(documentLooksLikeAsoImport("AGREED SCHEDULING ORDER.pdf"), true);
    assert.equal(documentLooksLikeAsoImport("Client A.S.O. filed.pdf"), true);
  });

  it("ignores unrelated scheduling documents", () => {
    assert.equal(documentLooksLikeAsoImport("Discovery Order.pdf"), false);
    assert.equal(documentLooksLikeAsoImport("Trial setting.pdf"), false);
    assert.equal(documentLooksLikeAsoImport(""), false);
    assert.equal(documentLooksLikeAsoImport(null), false);
  });
});
