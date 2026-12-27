/** The web app this build talks to. Set `WXT_APP_URL` to build for another address. */
export const APP_URL = new URL(
  import.meta.env.WXT_APP_URL ?? "http://localhost:3000",
).origin;
