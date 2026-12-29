import { describe, expect, it } from "vitest";
import { describeStatus } from "./item-status";

const save = { source: "web", error: null, note: null } as const;

describe("describeStatus", () => {
  it("says nothing about a save that is done", () => {
    expect(describeStatus({ ...save, status: "ready" })).toBeNull();
  });

  it("doesn't tell waiting from being processed", () => {
    expect(describeStatus({ ...save, status: "queued" })).toEqual(
      describeStatus({ ...save, status: "processing" }),
    );
  });

  it("names what is being read", () => {
    expect(
      describeStatus({ ...save, source: "youtube", status: "queued" })?.label,
    ).toBe("Reading the video");
  });

  it("says that a save with a temporary problem is tried again", () => {
    const text = describeStatus({
      ...save,
      status: "queued",
      error: "The site could not be reached.",
    });
    expect(text?.label).toBe("Trying again soon");
    expect(text?.detail).toMatch(/^The site could not be reached\. /);
  });

  it("tells a partly read save from one that couldn't be read", () => {
    const error = "The page is gone.";
    expect(describeStatus({ ...save, status: "ready", error })).toMatchObject({
      tone: "partial",
      detail: error,
    });
    expect(describeStatus({ ...save, status: "failed", error })).toMatchObject({
      tone: "problem",
      detail: `${error} Add a note to find it by your own words.`,
    });
  });
});
