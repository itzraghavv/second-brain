import { afterAll, beforeAll, expect, it } from "vitest";
import {
  admin,
  createTestUser,
  deleteTestUser,
  must,
  type TestUser,
} from "../../../../supabase/tests/helpers";
import type { Auth } from "./auth";
import { saveItem, updateItem } from "./items";

let user: TestUser;
let auth: Auth;

beforeAll(async () => {
  user = await createTestUser();
  auth = { userId: user.id, db: user.db, via: "session" };
});
afterAll(() => deleteTestUser(user));

async function readySave(url: string, title: string) {
  const { item } = await saveItem(auth, { url, title, tags: [] });
  must(
    await admin
      .from("items")
      .update({ status: "ready" })
      .eq("id", item.id)
      .select("id"),
  );
  return item;
}

it("reads a save again after a new title or note, but not after new tags", async () => {
  const { id } = await readySave("https://example.com/edit", "Old");

  const tagged = await updateItem(auth, id, { tags: ["later"] });
  expect(tagged).toMatchObject({ status: "ready", tags: ["later"] });

  const renamed = await updateItem(auth, id, { title: "New", note: "Why" });
  expect(renamed).toMatchObject({
    status: "queued",
    title: "New",
    note: "Why",
    tags: ["later"],
  });
});

it("leaves out a video's title while YouTube only gives its own name", async () => {
  const save = (url: string) =>
    saveItem(auth, { url, title: "YouTube", tags: [] });
  const video = await save("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  expect(video.item.title).toBeNull();
  const home = await save("https://www.youtube.com/");
  expect(home.item.title).toBe("YouTube");
});
