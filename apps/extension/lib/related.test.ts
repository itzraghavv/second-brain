import { ApiError, type ItemDetail, type RelatedItem } from "@sb/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findRelated } from "./related";

const queued = { id: "1", status: "queued" } as const;
const { signal } = new AbortController();

function api(...answers: (ItemDetail["status"] | Error)[]) {
  const last = answers.at(-1)!;
  return {
    getItem: vi.fn(async () => {
      const answer = answers.shift() ?? last;
      if (answer instanceof Error) throw answer;
      return { status: answer } as ItemDetail;
    }),
    getRelatedItems: vi.fn(async () => ({
      items: ["a", "b", "c", "d"].map((id) => ({ id }) as RelatedItem),
    })),
  };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

async function run(...args: Parameters<typeof findRelated>) {
  const result = findRelated(...args);
  await vi.runAllTimersAsync();
  return result;
}

describe("findRelated", () => {
  it("waits until the save is ready, then returns the first three", async () => {
    const client = api("queued", "processing", "ready");
    expect(await run(client, queued, signal)).toMatchObject({
      kind: "found",
      items: [{ id: "a" }, { id: "b" }, { id: "c" }],
    });
    expect(client.getItem).toHaveBeenCalledTimes(3);
  });

  it("doesn't wait for a save that is ready already", async () => {
    const client = api("ready");
    await run(client, { id: "1", status: "ready" }, signal);
    expect(client.getItem).not.toHaveBeenCalled();
    expect(client.getRelatedItems).toHaveBeenCalledWith("1");
  });

  it("says when there are none", async () => {
    const client = api("ready");
    client.getRelatedItems.mockResolvedValue({ items: [] });
    expect(await run(client, queued, signal)).toEqual({ kind: "none" });
  });

  it("keeps trying after a problem that may pass", async () => {
    const client = api(
      new TypeError("Failed to fetch"),
      new ApiError(500, "internal", "Oops"),
      "ready",
    );
    expect(await run(client, queued, signal)).toMatchObject({ kind: "found" });
  });

  it.each([
    ["failed", "failed" as const],
    ["gone", new ApiError(404, "not_found", "Merged")],
    ["disconnected", new ApiError(401, "unauthorized", "Revoked")],
  ])("stops when the save or the access is %s", async (kind, answer) => {
    const client = api(answer);
    expect(await run(client, queued, signal)).toEqual({ kind });
    expect(client.getItem).toHaveBeenCalledOnce();
  });

  it("gives up after a minute", async () => {
    const client = api("queued");
    const start = Date.now();
    expect(await run(client, queued, signal)).toEqual({ kind: "slow" });
    expect(Date.now() - start).toBeLessThanOrEqual(61_000);
  });

  it("stops asking once it is aborted", async () => {
    const client = api("queued");
    const aborted = AbortSignal.abort();
    expect(await run(client, queued, aborted)).toEqual({ kind: "slow" });
    expect(client.getItem).toHaveBeenCalledOnce();
  });
});
