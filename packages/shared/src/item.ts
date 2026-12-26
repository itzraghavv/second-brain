import { z } from "zod";

/** Where a save came from. Must match the `source_type` enum in Postgres. */
export const sourceTypeSchema = z.enum(["web", "x", "youtube", "note"]);
export type SourceType = z.infer<typeof sourceTypeSchema>;

/** Processing state of a save. Must match the `item_status` enum in Postgres. */
export const itemStatusSchema = z.enum([
  "queued",
  "processing",
  "ready",
  "failed",
]);
export type ItemStatus = z.infer<typeof itemStatusSchema>;
