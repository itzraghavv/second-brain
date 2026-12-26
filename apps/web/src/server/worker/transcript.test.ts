import { MAX_LENGTH } from "@sb/shared";
import { expect, it } from "vitest";
import { joinTranscript, splitTranscript } from "./transcript";

const transcript = [
  { text: "so a pool", start: 1.36 },
  { text: "[laughs] keeps connections", start: 61 },
];

it.each([
  "How pools work.\n\n0:00 Intro",
  "",
  "# Transcript\n\nThis heading is the description's own.",
])("comes back as it was stored, below %j", (text) => {
  expect(splitTranscript(joinTranscript(text, transcript))).toEqual({
    text,
    transcript,
  });
});

it("leaves other texts alone", () => {
  for (const text of ["", "A page.", "# Transcript\n\n[12] and\nmore"]) {
    expect(splitTranscript(text)).toEqual({ text, transcript: [] });
  }
});

it("drops whole lines from the end if it is too long", () => {
  const long = Array.from({ length: 10_000 }, (_, start) => ({
    text: "word ".repeat(20).trim(),
    start,
  }));
  const stored = joinTranscript("About", long);
  expect(stored.length).toBeLessThanOrEqual(MAX_LENGTH.capturedText);
  const kept = splitTranscript(stored).transcript;
  expect(kept).toEqual(long.slice(0, kept.length));
  expect(kept.length).toBeGreaterThan(4000);
});
