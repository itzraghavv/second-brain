/* global console, fetch, URL */
// Runs the worker over and over, because the database's schedule can't reach localhost.
// Usage: pnpm worker:dev [address], with http://localhost:3000 as the default address.
import { existsSync } from "node:fs";
import process, { env, exit, loadEnvFile } from "node:process";
import { setTimeout as sleep } from "node:timers/promises";

const PAUSE_MS = 3_000;
/** After a problem that affects every save, such as a missing key. */
const LONG_PAUSE_MS = 60_000;

const envFile = "apps/web/.env.local";
if (existsSync(envFile)) loadEnvFile(envFile);

const secret = env.WORKER_SECRET;
if (!secret) {
  console.error(`WORKER_SECRET isn't set. Add it to ${envFile}.`);
  exit(1);
}
const url = new URL(
  "/api/jobs/drain",
  process.argv[2] ?? "http://localhost:3000",
);
console.log(`Processing saves through ${url}. Stop with Ctrl+C.`);

let lastProblem;
for (;;) {
  const problem = await drain();
  if (problem && problem !== lastProblem) console.error(problem);
  lastProblem = problem;
  await sleep(problem ? LONG_PAUSE_MS : PAUSE_MS);
}

/** Returns what went wrong, if anything did. */
async function drain() {
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "x-worker-secret": secret },
    });
  } catch {
    return "The web app doesn't answer. Is `pnpm dev` running? Trying again every minute.";
  }
  if (response.status === 401) {
    return "The web app has another WORKER_SECRET.";
  }
  if (!response.ok) return `The worker failed (${response.status}).`;

  const { stopped, ...counts } = await response.json();
  const done = Object.entries(counts).filter(([, count]) => count > 0);
  if (done.length > 0) {
    console.log(done.map(([name, count]) => `${count} ${name}`).join(", "));
  }
  return stopped && `The worker stopped: ${stopped}`;
}
