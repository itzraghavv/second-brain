import "server-only";
import { randomBytes } from "node:crypto";
import type {
  CreatedToken,
  CreateToken,
  TokenInfo,
  TokenList,
} from "@sb/shared";
import { RequestError } from "./api";
import { hashToken, type Auth } from "./auth";
import { createSecretClient } from "./supabase";

const TOKEN_COLUMNS = "id, name, created_at, last_used_at";

/** The answer holds the only copy of the token: the database keeps just its hash. */
export async function createToken(
  { userId }: Auth,
  { name }: CreateToken,
): Promise<CreatedToken> {
  const token = `sb_pat_${randomBytes(32).toString("base64url")}`;

  // Signed-in users can't write hashes themselves, so this needs the secret key.
  const { data, error } = await createSecretClient()
    .from("api_tokens")
    .insert({ user_id: userId, name, token_hash: hashToken(token) })
    .select(TOKEN_COLUMNS)
    .single();
  if (error) throw error;
  return { ...toTokenInfo(data), token };
}

/** The tokens that still work, newest first. */
export async function listTokens({ db, userId }: Auth): Promise<TokenList> {
  const { data, error } = await db
    .from("api_tokens")
    .select(TOKEN_COLUMNS)
    .eq("user_id", userId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return { tokens: data.map(toTokenInfo) };
}

export async function revokeToken({ db, userId }: Auth, id: string) {
  const { data, error } = await db
    .from("api_tokens")
    .update({ revoked_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("id", id)
    .is("revoked_at", null)
    .select("id");
  if (error) throw error;
  if (data.length === 0) {
    throw new RequestError("not_found", "That token doesn't exist.");
  }
}

interface TokenRow {
  id: string;
  name: string;
  created_at: string;
  last_used_at: string | null;
}

function toTokenInfo(row: TokenRow): TokenInfo {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
  };
}
