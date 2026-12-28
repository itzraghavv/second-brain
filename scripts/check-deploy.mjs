/* global console, fetch, URL */
// Checks a deployed app from the outside, without signing in.
// Usage: pnpm check:deploy https://<app>
import process, { exit } from "node:process";

/** Where the database is. Elsewhere, every query crosses the world. */
const REGION = "bom1";

const address = process.argv[2];
if (!address || !URL.canParse(address)) {
  console.error("Usage: pnpm check:deploy https://<app>");
  exit(1);
}

let failed = false;
function report(ok, what, detail) {
  if (!ok) failed = true;
  console.log(`${ok ? "✓" : "✗"} ${what}${ok ? "" : `: ${detail}`}`);
}

/** Follows no redirects, because where one leads is what is being checked. */
async function ask(path, options) {
  const response = await fetch(new URL(path, address), {
    redirect: "manual",
    ...options,
  });
  return { response, body: await response.text() };
}

try {
  const login = await ask("/login");
  const page = login.response;
  report(
    page.status === 200 && login.body.includes("Second Brain"),
    "The sign-in page opens for everyone",
    page.headers.get("location")?.includes("vercel.com") || page.status === 401
      ? "Vercel asks for a login first. Use the production domain, or change Deployment Protection"
      : `it answered ${page.status}`,
  );

  const home = await ask("/");
  report(
    home.response.status === 200 &&
      home.body.includes("It’s in here somewhere"),
    "Visitors see the landing page",
    `/ answered ${home.response.status}`,
  );

  const closed = await ask("/settings");
  const target = closed.response.headers.get("location") ?? "";
  report(
    new URL(target, address).pathname === "/login",
    "Other pages send visitors to the sign-in page",
    `/settings answered ${closed.response.status}`,
  );

  for (const [what, headers] of [
    ["without the secret", {}],
    ["with a wrong secret", { "x-worker-secret": "wrong" }],
  ]) {
    const { response } = await ask("/api/jobs/drain", {
      method: "POST",
      headers,
    });
    report(
      response.status === 401,
      `The worker refuses a call ${what}`,
      `it answered ${response.status}`,
    );
  }

  for (const path of ["/api/items", "/api/search?q=test", "/api/tokens"]) {
    const { response } = await ask(path);
    report(
      response.status === 401,
      `${path} needs a sign-in`,
      `it answered ${response.status}`,
    );
  }
  const badToken = await ask("/api/items", {
    headers: { Authorization: `Bearer sb_pat_${"A".repeat(43)}` },
  });
  // Looking the token up takes the database and the secret key, so this tests both.
  report(
    badToken.response.status === 401,
    "An unknown extension token is refused, and the database answers",
    `it answered ${badToken.response.status}. Check the Supabase values`,
  );

  // Looks like bom1::bom1::abc or, for a visitor elsewhere, sin1::bom1::abc.
  const route = badToken.response.headers.get("x-vercel-id");
  if (route) {
    const ranIn = route.split("::").at(-2);
    report(ranIn === REGION, `Functions run in ${REGION}`, `ran in ${ranIn}`);
  } else {
    console.log("- Not on Vercel, so the region wasn't checked");
  }
} catch (error) {
  report(false, address, error.cause?.message ?? error.message);
}
exit(failed ? 1 : 0);
