import { createServerClient } from "@supabase/ssr";
import { NextRequest } from "next/server";
import { beforeEach, expect, test, vi } from "vitest";
import { proxy } from "./proxy";

vi.mock("@supabase/ssr", () => ({ createServerClient: vi.fn() }));

/** What the proxy does with a visit, where the session is refreshed on the way. */
async function visit(path: string, { signedIn }: { signedIn: boolean }) {
  vi.mocked(createServerClient).mockImplementation(((
    _url: string,
    _key: string,
    { cookies }: { cookies: { setAll: (...args: unknown[]) => void } },
  ) => ({
    auth: {
      getClaims: async () => {
        cookies.setAll([{ name: "session", value: "new", options: {} }], {
          "cache-control": "no-store",
        });
        return { data: signedIn ? { claims: {} } : null };
      },
    },
  })) as never);
  const response = await proxy(
    new NextRequest(new URL(path, "https://app.test")),
  );
  return {
    shows: response.headers.get("x-middleware-rewrite"),
    sentTo: response.headers.get("location"),
    session: response.cookies.get("session")?.value,
    caching: response.headers.get("cache-control"),
  };
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "key");
});

const kept = { session: "new", caching: "no-store" };

test("visitors see the landing page at /", async () => {
  expect(await visit("/", { signedIn: false })).toEqual({
    shows: "https://app.test/welcome",
    sentTo: null,
    ...kept,
  });
});

test("members see their saves at /", async () => {
  expect(await visit("/", { signedIn: true })).toEqual({
    shows: null,
    sentTo: null,
    ...kept,
  });
});

test.each([
  ["/settings", "/login?next=%2Fsettings"],
  ["/?tab=failed", "/login?next=%2F%3Ftab%3Dfailed"],
])("visitors to %s sign in first", async (path, login) => {
  expect(await visit(path, { signedIn: false })).toEqual({
    shows: null,
    sentTo: `https://app.test${login}`,
    ...kept,
  });
});

test.each(["/login", "/welcome", "/api/items"])(
  "visitors can open %s",
  async (path) => {
    const { shows, sentTo } = await visit(path, { signedIn: false });
    expect({ shows, sentTo }).toEqual({ shows: null, sentTo: null });
  },
);

test("members skip the sign-in page", async () => {
  const { sentTo } = await visit("/login?next=/settings", { signedIn: true });
  expect(sentTo).toBe("https://app.test/settings");
});
