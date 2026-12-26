import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  admin,
  anonymous,
  createTestUser,
  deleteTestUser,
  isLocalDatabase,
  must,
  type TestUser,
} from "./helpers";

const PERMISSION_DENIED = "42501";
const listed = `listed-${crypto.randomUUID()}@example.com`;
let user: TestUser;

beforeAll(async () => {
  user = await createTestUser();
  const { error } = await admin
    .from("allowed_emails")
    .insert({ email: listed });
  if (error) throw error;
});

afterAll(async () => {
  await admin.from("allowed_emails").delete().eq("email", listed);
  await deleteTestUser(user);
});

describe("require_allowed_email", () => {
  const check = async (email: string | null) =>
    must(
      await admin.rpc("require_allowed_email", { event: { user: { email } } }),
    );

  it("lets a listed email through, whatever its case", async () => {
    expect(await check(listed)).toEqual({});
    expect(await check(listed.toUpperCase())).toEqual({});
  });

  it("refuses other emails, and accounts without one", async () => {
    const refused = { error: { http_code: 403 } };
    expect(await check("stranger@example.com")).toMatchObject(refused);
    expect(await check("")).toMatchObject(refused);
    expect(await check(null)).toMatchObject(refused);
  });
});

describe("the allow list", () => {
  it.each([
    ["a signed-in user", () => user.db],
    ["someone who isn't signed in", () => anonymous],
  ])("can't be read or extended by %s", async (_who, db) => {
    const read = await db().from("allowed_emails").select("email");
    expect(read.error?.code).toBe(PERMISSION_DENIED);

    const added = await db()
      .from("allowed_emails")
      .insert({ email: "planted@example.com" });
    expect(added.error?.code).toBe(PERMISSION_DENIED);
  });
});

// On a hosted project the hook is switched on in the dashboard, so this may not apply.
describe.runIf(isLocalDatabase)("signing up", () => {
  it("fails for an email that isn't listed", async () => {
    const { error } = await anonymous.auth.signInWithOtp({
      email: `stranger-${crypto.randomUUID()}@example.com`,
    });
    // apps/web/src/lib/auth-errors.ts looks for this text.
    expect(error?.message).toContain("not on the allow list");
  });
});
