import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import {
  chooseEmbedder,
  createVoyageReranker,
  NO_EMBEDDING_KEY,
} from "@sb/core";
import type { Database } from "@sb/shared";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Stop } from "./stop";

export type Db = SupabaseClient<Database>;

const ENV_FILE = "apps/web/.env.local";

function loadEnv() {
  const path = fileURLToPath(new URL(`../../${ENV_FILE}`, import.meta.url));
  // Variables that are already set win.
  if (existsSync(path)) loadEnvFile(path);
}

function env(name: string): string {
  loadEnv();
  const value = process.env[name];
  if (!value) throw new Stop(`${name} isn't set. Add it to ${ENV_FILE}.`);
  return value;
}

/** Skips row-level security, so every query has to filter by `userId`. */
export async function connect(): Promise<{ db: Db; userId: string }> {
  const url = env("NEXT_PUBLIC_SUPABASE_URL");
  const db = createClient<Database>(url, env("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  console.log(`Database: ${new URL(url).hostname}`);
  return { db, userId: process.env["EVAL_USER_ID"] || (await onlyUser(db)) };
}

async function onlyUser(db: Db): Promise<string> {
  const { data, error } = await db.auth.admin.listUsers();
  if (error) throw error;
  const [first, ...others] = data.users;
  if (!first) throw new Stop("This database has no users. Sign in to the app.");
  if (others.length === 0) return first.id;
  const list = data.users.map(({ id, email }) => `  ${id}  ${email ?? ""}`);
  throw new Stop(
    `Set EVAL_USER_ID in ${ENV_FILE} to the account whose saves to search:\n${list.join("\n")}`,
  );
}

/** The one the app uses, for queries. */
export function embedder() {
  loadEnv();
  const chosen = chooseEmbedder(process.env, { purpose: "query" });
  if (!chosen) throw new Stop(`${NO_EMBEDDING_KEY}. Add one to ${ENV_FILE}.`);
  return chosen;
}

export function voyage() {
  return createVoyageReranker({ apiKey: env("RERANK_API_KEY") });
}
