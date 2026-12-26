import {
  connectReplySchema,
  EXTENSION_ID,
  type ConnectMessage,
} from "@sb/shared";

/** The part of Chrome's messaging that web pages get when an extension listens to them. */
interface ChromeRuntime {
  sendMessage(
    extensionId: string,
    message: unknown,
    callback: (reply: unknown) => void,
  ): void;
  /** Set while the callback runs, if the message didn't arrive. */
  lastError?: { message?: string };
}

function chromeRuntime(): ChromeRuntime | undefined {
  return (globalThis as { chrome?: { runtime?: ChromeRuntime } }).chrome
    ?.runtime;
}

/** False if no extension accepts messages from this page. */
export function canReachExtension(): boolean {
  return chromeRuntime() !== undefined;
}

/** Resolves to whether the extension has stored the token. */
export function sendTokenToExtension(token: string): Promise<boolean> {
  const runtime = chromeRuntime();
  if (!runtime) return Promise.resolve(false);

  const message: ConnectMessage = { type: "connect", token };
  return new Promise((resolve) => {
    runtime.sendMessage(EXTENSION_ID, message, (reply) => {
      // Reading lastError tells Chrome the failure was noticed.
      const failed = runtime.lastError !== undefined;
      resolve(!failed && connectReplySchema.safeParse(reply).success);
    });
  });
}
