import { canonicalizeUrl } from "@sb/core";
import { z } from "zod";
import type { Db } from "./env";
import type { Label } from "./files";

const PAGE_SIZE = 1000;

export interface Save {
  id: string;
  canonical_url: string | null;
  url: string | null;
  title: string | null;
  site: string | null;
  note: string | null;
  metadata: unknown;
}

/** What a label calls a save. Unlike the id, an address is the same in every database. */
export function saveKey({
  id,
  canonical_url,
}: Pick<Save, "id" | "canonical_url">): string {
  return canonical_url ?? `note:${id}`;
}

/** All saves of the user that search can find. */
export async function loadSaves(db: Db, userId: string): Promise<Save[]> {
  const saves: Save[] = [];
  for (;;) {
    const { data, error } = await db
      .from("items")
      .select("id, canonical_url, url, title, site, note, metadata")
      .eq("user_id", userId)
      .eq("status", "ready")
      .order("id")
      .range(saves.length, saves.length + PAGE_SIZE - 1);
    if (error) throw error;
    saves.push(...data);
    if (data.length < PAGE_SIZE) return saves;
  }
}

const earlierSchema = z.object({
  merged_urls: z.array(z.string()).default([]),
  aliases: z.array(z.string()).default([]),
});

/**
 * Turns labels into grades by save id, for each query. `missing` are the labels whose save
 * isn't in this database.
 */
export function resolveLabels(labels: Label[], saves: Save[]) {
  const ids = new Map<string, string>();
  for (const { id, metadata } of saves) {
    // The worker may have merged a save into another one since it was labeled, or changed its
    // address to the page's real one.
    const { data } = earlierSchema.safeParse(metadata);
    for (const url of [...(data?.merged_urls ?? []), ...(data?.aliases ?? [])])
      ids.set(canonicalizeUrl(url) ?? url, id);
  }
  for (const save of saves) ids.set(saveKey(save), save.id);

  const grades = new Map<string, Map<string, number>>();
  const missing: Label[] = [];
  for (const label of labels) {
    const id = ids.get(label.canonical_url);
    if (!id) {
      missing.push(label);
      continue;
    }
    const ofQuery = grades.get(label.query_id) ?? new Map<string, number>();
    ofQuery.set(id, Math.max(label.grade, ofQuery.get(id) ?? 0));
    grades.set(label.query_id, ofQuery);
  }
  return { grades, missing };
}
