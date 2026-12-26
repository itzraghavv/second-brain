import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor } from "./cursor";

describe("cursor", () => {
  it("survives a round trip, with microseconds", () => {
    const cursor = {
      savedAt: "2026-12-26T19:00:00.123456+00:00",
      id: "0b9b5a57-6c6c-4f0e-9d0b-3a4b7f1f2c11",
    };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it.each([
    "",
    "nonsense",
    encodeCursor({ savedAt: "yesterday", id: "1" }),
    encodeCursor({
      savedAt: '2026-12-26T19:00:00Z",id.not.is.null',
      id: "0b9b5a57-6c6c-4f0e-9d0b-3a4b7f1f2c11",
    }),
  ])("refuses %j", (value) => {
    expect(decodeCursor(value)).toBeNull();
  });
});
