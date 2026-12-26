import { describe, expect, it } from "vitest";
import { itemStatusSchema, sourceTypeSchema } from "./index";

describe("item enums", () => {
  it("accepts known sources and rejects others", () => {
    expect(sourceTypeSchema.parse("youtube")).toBe("youtube");
    expect(sourceTypeSchema.safeParse("pdf").success).toBe(false);
  });

  it("accepts known statuses and rejects others", () => {
    expect(itemStatusSchema.parse("queued")).toBe("queued");
    expect(itemStatusSchema.safeParse("done").success).toBe(false);
  });
});
