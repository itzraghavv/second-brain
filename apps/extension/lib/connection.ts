import {
  accessTokenSchema,
  ApiClient,
  ApiError,
  connectMessageSchema,
  type ConnectReply,
  statusMessageSchema,
  type StatusReply,
} from "@sb/shared";
import { APP_URL } from "./app-url";

/** `refused` means the server no longer accepts the token, so the user must reconnect. */
export type Connection =
  { status: "connected"; token: string } | { status: "refused" };

/** Null until the user connects. */
export const connection = storage.defineItem<Connection | null>(
  "local:connection",
  { fallback: null },
);

/** An API client that acts as the connected user, or null if there is none. */
export async function getApi(): Promise<ApiClient | null> {
  const current = await connection.getValue();
  return current?.status === "connected" ? apiWith(current.token) : null;
}

/** Opens the page in the web app that creates a token and sends it here. */
export async function openConnectPage() {
  await browser.tabs.create({ url: `${APP_URL}/extension/connect` });
}

/** Connects with a token the user pasted. Throws an error fit to show if it doesn't work. */
export async function connectWithToken(pasted: string) {
  const token = accessTokenSchema.safeParse(pasted.trim());
  if (!token.success) {
    throw new Error("That isn't a Second Brain token. It starts with sb_pat_.");
  }
  try {
    await new ApiClient({ baseUrl: APP_URL, token: token.data }).listItems({
      limit: 1,
    });
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.code !== "unauthorized") throw error;
      throw new Error("That token doesn't work. It may have been revoked.", {
        cause: error,
      });
    }
    throw new Error(`Couldn't reach ${APP_URL}. Try again.`, { cause: error });
  }
  await connection.setValue({ status: "connected", token: token.data });
}

/** Forgets the token here. It keeps working until it is revoked in the web app. */
export async function disconnect() {
  await connection.setValue(null);
}

/** Asks the server, because the token may have been revoked since it was last used. */
async function currentUserId(): Promise<string | null> {
  try {
    return (await (await getApi())?.getMe())?.id ?? null;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

/** Answers the web app: its Connect page and Settings. Call it when the background starts. */
export function listenForConnection() {
  // By default, scripts running inside web pages could read the token too.
  void browser.storage.local.setAccessLevel({
    accessLevel: "TRUSTED_CONTEXTS",
  });

  browser.runtime.onMessageExternal.addListener(
    (message: unknown, sender, sendResponse) => {
      if (sender.origin !== APP_URL) return;
      if (statusMessageSchema.safeParse(message).success) {
        currentUserId().then(
          (userId) => sendResponse({ userId } satisfies StatusReply),
          // Anything but a real reply means that it isn't known.
          () => sendResponse(null),
        );
        return true;
      }
      const parsed = connectMessageSchema.safeParse(message);
      if (!parsed.success) return;

      connection
        .setValue({ status: "connected", token: parsed.data.token })
        .then(() => sendResponse({ connected: true } satisfies ConnectReply));
      return true; // The answer comes later.
    },
  );
}

function apiWith(token: string) {
  return new ApiClient({
    baseUrl: APP_URL,
    token,
    async fetch(...args) {
      const response = await fetch(...args);
      if (response.status === 401) await markRefused(token);
      return response;
    },
  });
}

/** Leaves the connection alone if the user has already reconnected with a new token. */
async function markRefused(token: string) {
  const current = await connection.getValue();
  if (current?.status === "connected" && current.token === token) {
    await connection.setValue({ status: "refused" });
  }
}
