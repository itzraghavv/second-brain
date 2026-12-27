import { expect, it, vi } from "vitest";
import type { Embedder } from "../embedder";
import { cacheEmbeddings } from "./embedding-cache";

function setUp(maxEntries?: number) {
  const embed = vi.fn<Embedder["embed"]>(async (texts) =>
    texts.map((text) => [text.length]),
  );
  return {
    embed,
    cached: cacheEmbeddings({ model: "test", dims: 1, embed }, maxEntries),
  };
}

it("only asks for texts it hasn't seen", async () => {
  const { embed, cached } = setUp();
  await cached.embed(["one"]);
  expect(await cached.embed(["three", "one", "three"])).toEqual([
    [5],
    [3],
    [5],
  ]);
  expect(embed.mock.calls).toEqual([[["one"]], [["three"]]]);
});

it("forgets the text that was used longest ago", async () => {
  const { embed, cached } = setUp(2);
  for (const text of ["a", "b", "a", "c"]) await cached.embed([text]);
  embed.mockClear();
  await cached.embed(["a"]);
  expect(embed).not.toHaveBeenCalled();
  await cached.embed(["b"]);
  expect(embed).toHaveBeenCalledOnce();
});

it("doesn't remember a failure", async () => {
  const { embed, cached } = setUp();
  embed.mockRejectedValueOnce(new Error("Busy"));
  await expect(cached.embed(["one"])).rejects.toThrow("Busy");
  expect(await cached.embed(["one"])).toEqual([[3]]);
});
