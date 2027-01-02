import {
  connectReplySchema,
  EXTENSION_ID,
  type ConnectMessage,
  type StatusMessage,
  statusReplySchema,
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
export async function sendTokenToExtension(token: string): Promise<boolean> {
  const reply = await send({ type: "connect", token });
  return connectReplySchema.safeParse(reply).success;
}

export type ExtensionState =
  | "connected"
  /** Connected, but to someone else's account. */
  | "other-account"
  | "disconnected"
  /** No answer: not installed after all, an older version, or it can't reach the server. */
  | "unknown"
  | "not-installed";

/** Whether the extension in this browser saves to this user's account. */
export async function askExtension(userId: string): Promise<ExtensionState> {
  if (!canReachExtension()) return "not-installed";
  const reply = statusReplySchema.safeParse(await send({ type: "status" }));
  if (!reply.success) return "unknown";
  if (reply.data.userId === null) return "disconnected";
  return reply.data.userId === userId ? "connected" : "other-account";
}

/** Resolves to the extension's reply, or undefined if there is none. */
function send(message: ConnectMessage | StatusMessage): Promise<unknown> {
  const runtime = chromeRuntime();
  if (!runtime) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    runtime.sendMessage(EXTENSION_ID, message, (reply) => {
      // Reading lastError tells Chrome the failure was noticed.
      resolve(runtime.lastError ? undefined : reply);
    });
  });
}
