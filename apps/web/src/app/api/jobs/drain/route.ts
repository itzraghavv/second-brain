import { createHash, timingSafeEqual } from "node:crypto";
import { errorResponse } from "@/server/api";
import { drainQueue } from "@/server/worker";

/** The longest that Vercel's free plan allows. Must match the worker's own limit. */
export const maxDuration = 300;

/** Runs the worker. Called by the database's schedule, and by `pnpm worker:dev`. */
export async function POST(request: Request) {
  if (!isWorkerSecret(request.headers.get("x-worker-secret"))) {
    return errorResponse("unauthorized", "The worker secret is wrong.");
  }
  try {
    const result = await drainQueue();
    if (result.stopped) console.warn(`The worker stopped: ${result.stopped}`);
    return Response.json(result);
  } catch (error) {
    console.error(error);
    return errorResponse("internal", "The worker failed. See the server log.");
  }
}

function isWorkerSecret(given: string | null): boolean {
  const secret = process.env.WORKER_SECRET;
  if (!secret) {
    console.error("WORKER_SECRET isn't set, so the worker can't be called.");
    return false;
  }
  // Hashes have equal lengths, and comparing them in constant time reveals nothing.
  const hash = (text: string) => createHash("sha256").update(text).digest();
  return given !== null && timingSafeEqual(hash(given), hash(secret));
}
