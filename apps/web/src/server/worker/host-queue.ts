import { setTimeout as sleep } from "node:timers/promises";

/**
 * Runs one task per host at a time, with a pause in between, so that importing a hundred
 * bookmarks of one site doesn't flood it.
 */
export class HostQueue {
  readonly #pauseMs: number;
  readonly #last = new Map<string, Promise<unknown>>();

  constructor(pauseMs = 1000) {
    this.#pauseMs = pauseMs;
  }

  run<T>(host: string, task: () => Promise<T>): Promise<T> {
    const previous = this.#last.get(host);
    const result = previous ? previous.then(task) : task();
    // Settles after the pause, whether or not the task worked.
    const pause = () => sleep(this.#pauseMs);
    this.#last.set(host, result.then(pause, pause));
    return result;
  }
}
