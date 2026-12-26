import { expect, it } from "vitest";
import { HostQueue } from "./host-queue";

it("runs one task per host at a time, and doesn't stop after an error", async () => {
  const queue = new HostQueue(5);
  const log: string[] = [];
  const task = (name: string) => async () => {
    log.push(`${name} starts`);
    await new Promise((done) => setTimeout(done, 10));
    log.push(`${name} ends`);
    if (name === "a1") throw new Error("a1 failed");
  };
  const a1 = queue.run("a.com", task("a1"));
  const a2 = queue.run("a.com", task("a2"));
  const b1 = queue.run("b.com", task("b1"));
  await expect(a1).rejects.toThrow("a1 failed");
  await Promise.all([a2, b1]);
  expect(log.indexOf("a2 starts")).toBeGreaterThan(log.indexOf("a1 ends"));
  expect(log.indexOf("b1 starts")).toBeLessThan(log.indexOf("a1 ends"));
});
