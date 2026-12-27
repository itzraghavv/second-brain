import "server-only";
import { chooseEmbedder, type Embedder, NO_EMBEDDING_KEY } from "@sb/core";
import type { DrainResult } from "@sb/shared";
import { after } from "next/server";
import { createSecretClient, type Db } from "../supabase";
import { MAX_ATTEMPTS } from "./errors";
import type { ItemRow } from "./extract";
import { createPageFetcher } from "./fetch-page";
import { HostQueue } from "./host-queue";
import { processItem, type WorkerDeps } from "./process";

/** Vercel stops a function after this long. The routes that run the worker set it too. */
const MAX_DURATION_S = 300;
/** No new saves are claimed after this, so that the last ones have time to finish. */
const CLAIM_FOR_MS = MAX_DURATION_S * 0.6 * 1000;
/** Mostly spent waiting for sites and embeddings. */
const CONCURRENCY = 4;

const NO_KEY = `${NO_EMBEDDING_KEY}, so saves stay queued.`;

const fetchPage = createPageFetcher();
/** One for all runs, because it remembers how far it got with a long text. */
let embedder: Embedder | undefined;

/** Processes queued saves until none are left or the time is up. */
export async function drainQueue(
  deps: WorkerDeps | null = createDeps(),
  claimForMs = CLAIM_FOR_MS,
): Promise<DrainResult> {
  const result: DrainResult = { ready: 0, retry: 0, failed: 0, merged: 0 };
  if (!deps) return { ...result, stopped: NO_KEY };

  const hosts = new HostQueue();
  const polite: WorkerDeps = {
    ...deps,
    fetchPage: (url, data) =>
      hosts.run(new URL(url).host, () => deps.fetchPage(url, data)),
  };
  const deadline = Date.now() + claimForMs;

  async function work() {
    while (!result.stopped && Date.now() < deadline) {
      const item = await claim(polite.db);
      if (!item) return;
      const { outcome, stop } = await processItem(item, polite);
      if (outcome !== "stale") result[outcome] += 1;
      if (stop) result.stopped = stop;
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, work));
  return result;
}

/**
 * Processes one save right after the response, ahead of the queue. If this doesn't finish,
 * the schedule picks the save up.
 */
export function processSoon(itemId: string) {
  after(async () => {
    try {
      const deps = createDeps();
      if (!deps) return console.warn(NO_KEY);
      const item = await claim(deps.db, itemId);
      if (item) await processItem(item, deps);
    } catch (error) {
      console.error(`Processing ${itemId} failed.`, error);
    }
  });
}

/** Leases one due save. The lease outlasts the function, so only a dead worker loses it. */
async function claim(db: Db, itemId?: string): Promise<ItemRow | undefined> {
  const { data, error } = await db.rpc("claim_items", {
    p_limit: 1,
    p_lock_seconds: MAX_DURATION_S,
    p_max_attempts: MAX_ATTEMPTS,
    p_item_id: itemId,
  });
  if (error) throw error;
  return data[0];
}

function createDeps(): WorkerDeps | null {
  embedder ??= chooseEmbedder(process.env, { purpose: "document" });
  return embedder ? { db: createSecretClient(), embedder, fetchPage } : null;
}
