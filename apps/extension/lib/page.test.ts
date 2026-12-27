import { MAX_LENGTH, saveItemSchema } from "@sb/shared";
import { describe, expect, it } from "vitest";
import { isSavable, toSaveInput } from "./page";
import { addTags } from "./tags";

describe("isSavable", () => {
  it("takes web pages only", () => {
    expect(isSavable("https://example.com")).toBe(true);
    expect(isSavable("chrome://extensions")).toBe(false);
    expect(isSavable("file:///C:/notes.html")).toBe(false);
    expect(isSavable(undefined)).toBe(false);
  });
});

describe("toSaveInput", () => {
  it("cuts long texts to what the API accepts", () => {
    const long = "é".repeat(MAX_LENGTH.capturedText + 1);
    const page = {
      url: "https://e.com",
      title: long,
      text: long,
      selection: long,
    };
    const saved = saveItemSchema.parse(toSaveInput(page));
    expect(saved.title).toHaveLength(MAX_LENGTH.title);
    expect(saved.selection).toHaveLength(MAX_LENGTH.selection);
    expect(saved.capturedText).toHaveLength(MAX_LENGTH.capturedText);
  });
});

describe("addTags", () => {
  it("splits, lowers and drops repeats", () => {
    expect(addTags(["db"], " Postgres, DB ,,")).toEqual(["db", "postgres"]);
  });

  it("never makes a list the API refuses", () => {
    const typed = Array.from(
      { length: 30 },
      (_, i) => `${i}-${"x".repeat(60)}`,
    );
    const tags = addTags([], typed.join(","));
    expect(saveItemSchema.parse({ note: "n", tags }).tags).toHaveLength(20);
  });
});
