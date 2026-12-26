import { z } from "zod";
import { accessTokenSchema } from "./api";

// What the web app's Connect page and the Chrome extension agree on.

/** Set by `key` in the extension's manifest, so it is the same on every computer. */
export const EXTENSION_ID = "ficnjbmhjciknlikglnpfgfcgmkicgen";

/** Sent by the Connect page to hand the extension its token. */
export const connectMessageSchema = z.object({
  type: z.literal("connect"),
  token: accessTokenSchema,
});
export type ConnectMessage = z.infer<typeof connectMessageSchema>;

/** The extension's answer once it has stored the token. */
export const connectReplySchema = z.object({ connected: z.literal(true) });
export type ConnectReply = z.infer<typeof connectReplySchema>;
