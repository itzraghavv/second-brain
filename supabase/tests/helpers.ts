import type { Database } from "@sb/shared";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type Db = SupabaseClient<Database>;

function env(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set. Fill in apps/web/.env.local first.`);
  }
  return value;
}

const url = env("NEXT_PUBLIC_SUPABASE_URL");
const publishableKey = env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
const secretKey = env("SUPABASE_SECRET_KEY");

/** True for a throwaway local database, where a test may touch every row. */
export const isLocalDatabase = ["127.0.0.1", "localhost"].includes(
  new URL(url).hostname,
);

function connect(key: string): Db {
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Skips row-level security, like the worker. */
export const admin = connect(secretKey);

/** Not signed in. */
export const anonymous = connect(publishableKey);

export interface TestUser {
  id: string;
  db: Db;
}

/** Creates a throwaway user and signs them in. */
export async function createTestUser(): Promise<TestUser> {
  const email = `test-${crypto.randomUUID()}@example.com`;
  const password = crypto.randomUUID();

  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (created.error) throw created.error;

  const db = connect(publishableKey);
  const signedIn = await db.auth.signInWithPassword({ email, password });
  if (signedIn.error) {
    // The caller never gets this user, so it couldn't delete them.
    await admin.auth.admin.deleteUser(created.data.user.id);
    throw signedIn.error;
  }

  return { id: created.data.user.id, db };
}

/** Deletes the user, and through the foreign keys everything they own. */
export async function deleteTestUser(user: TestUser | undefined) {
  if (!user) return;
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) throw error;
}

/** Claims one item, like the worker does, without touching anything else in the queue. */
export async function claimItem(itemId: string): Promise<string> {
  const claimId = crypto.randomUUID();
  const { error } = await admin
    .from("items")
    .update({ status: "processing", claim_id: claimId })
    .eq("id", itemId);
  if (error) throw error;
  return claimId;
}

/** Returns the rows, or throws so that a failed setup can't look like a pass. */
export function must<T>(result: { data: T; error: unknown }): NonNullable<T> {
  if (result.error) throw result.error;
  if (result.data === null || result.data === undefined) {
    throw new Error("The query returned nothing.");
  }
  return result.data;
}

/** A 1536-dimension vector that points along one axis, in pgvector's text form. */
export function axisVector(axis: number): string {
  const values = new Array<number>(1536).fill(0);
  values[axis] = 1;
  return JSON.stringify(values);
}
