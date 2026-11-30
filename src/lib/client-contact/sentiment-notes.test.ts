import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseStoredSentimentNotes, serializeSentimentNotes } from "./repository";

describe("sentiment note storage", () => {
  it("parses legacy plain-text notes as a single entry", () => {
    assert.deepEqual(parseStoredSentimentNotes("Disengaging client."), ["Disengaging client."]);
  });

  it("round-trips a JSON note history", () => {
    const stored = serializeSentimentNotes(["First note", "Second note"]);
    assert.deepEqual(parseStoredSentimentNotes(stored), ["First note", "Second note"]);
  });

  it("parses object-shaped JSON entries", () => {
    assert.deepEqual(
      parseStoredSentimentNotes(JSON.stringify([{ text: "Hello" }, { text: "World" }])),
      ["Hello", "World"],
    );
  });
});
