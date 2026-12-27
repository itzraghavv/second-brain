import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  admin,
  createTestUser,
  deleteTestUser,
  must,
  type TestUser,
} from "../../../../supabase/tests/helpers";
import type { Auth } from "./auth";
import { getRelatedItems } from "./items";

let user: TestUser;
let other: TestUser;

beforeAll(async () => {
  [user, other] = await Promise.all([createTestUser(), createTestUser()]);
});

afterAll(() => Promise.all([deleteTestUser(user), deleteTestUser(other)]));

/** A save whose meaning is a mix of topics, given as weights per topic. */
async function add(
  title: string,
  topics: Record<number, number> | null,
  owner = user,
): Promise<string> {
  const embedding = new Array<number>(1536).fill(0);
  for (const [topic, weight] of Object.entries(topics ?? {})) {
    embedding[Number(topic)] = weight;
  }
  const { id } = must(
    await admin
      .from("items")
      .insert({
        user_id: owner.id,
        source: "note",
        note: title,
        title,
        status: topics ? "ready" : "queued",
        embedding: topics && JSON.stringify(embedding),
      })
      .select("id")
      .single(),
  );
  return id;
}

describe("getRelatedItems", () => {
  // A token's client skips row-level security, so the queries alone must keep users apart.
  it.each(["session", "token"] as const)(
    "returns the closest saves above the floor, for a %s",
    async (via) => {
      const auth: Auth = {
        userId: user.id,
        db: via === "session" ? user.db : admin,
        via,
      };
      await admin.from("items").delete().eq("user_id", user.id);
      const id = await add("Postgres pooling", { 1: 1 });
      await add("Unrelated", { 2: 1 });
      await add("Just below the floor", { 1: 0.34, 3: 0.94 });
      await add("Just above the floor", { 1: 0.36, 4: 0.933 });
      await add("Close", { 1: 0.9, 5: 0.436 });
      await add("Not processed yet", null);
      await add("Someone else's", { 1: 1 }, other);

      const { items } = await getRelatedItems(auth, id);
      expect(items.map((item) => item.title)).toEqual([
        "Close",
        "Just above the floor",
      ]);
      expect(items[0]?.similarity).toBeCloseTo(0.9, 2);
    },
  );

  it("returns at most five", async () => {
    const id = await add("Many", { 10: 1 });
    for (let i = 0; i < 6; i++)
      await add(`Near ${i}`, { 10: 1, [20 + i]: 0.1 });
    const auth: Auth = { userId: user.id, db: user.db, via: "session" };
    expect((await getRelatedItems(auth, id)).items).toHaveLength(5);
  });

  it("returns none for a save without an embedding", async () => {
    const id = await add("Waiting", null);
    const auth: Auth = { userId: user.id, db: user.db, via: "session" };
    expect(await getRelatedItems(auth, id)).toEqual({ items: [] });
  });
});
