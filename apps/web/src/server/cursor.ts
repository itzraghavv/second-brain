import { z } from "zod";

// A page ends at an item's save time and ID, so new saves don't shift the next page.
const cursorSchema = z.tuple([z.iso.datetime({ offset: true }), z.uuid()]);

export interface Cursor {
  savedAt: string;
  id: string;
}

export function encodeCursor({ savedAt, id }: Cursor): string {
  return Buffer.from(JSON.stringify([savedAt, id])).toString("base64url");
}

/** Null if it isn't a cursor we made. The values are safe to use in a filter. */
export function decodeCursor(cursor: string): Cursor | null {
  try {
    const json = Buffer.from(cursor, "base64url").toString();
    const [savedAt, id] = cursorSchema.parse(JSON.parse(json));
    return { savedAt, id };
  } catch {
    return null;
  }
}
