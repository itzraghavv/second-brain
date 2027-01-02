"use client";

import { ApiClient, ApiError } from "@sb/shared";
import Link from "next/link";
import { useState } from "react";
import { NewToken } from "@/components/new-token";
import { canReachExtension, sendTokenToExtension } from "@/lib/extension";

const api = new ApiClient();

type State =
  | { step: "ready"; failure?: string }
  | { step: "connecting" }
  | { step: "connected" }
  | { step: "not-installed" }
  /** The token exists, but the extension didn't take it. */
  | { step: "undelivered"; token: string };

export function ConnectButton() {
  const [state, setState] = useState<State>({ step: "ready" });

  async function connect() {
    // Checked first, so that no token is created for nothing.
    if (!canReachExtension()) {
      setState({ step: "not-installed" });
      return;
    }
    setState({ step: "connecting" });
    try {
      const { token } = await api.createToken({ name: "Chrome extension" });
      const connected = await sendTokenToExtension(token);
      setState(
        connected ? { step: "connected" } : { step: "undelivered", token },
      );
    } catch (error) {
      setState({
        step: "ready",
        failure:
          error instanceof ApiError
            ? error.message
            : "Couldn't reach the server. Try again.",
      });
    }
  }

  if (state.step === "connected") {
    return (
      <p role="status">
        Connected. To save a page, click the extension&apos;s icon or press
        Alt+Shift+S on it. You can disconnect in{" "}
        <Link href="/settings" className="underline underline-offset-4">
          Settings
        </Link>
        .
      </p>
    );
  }
  if (state.step === "undelivered") {
    return (
      <div role="alert" className="flex flex-col gap-4">
        <p>
          The extension didn&apos;t answer. Open its options, choose &ldquo;Use
          a token instead&rdquo;, and paste this token:
        </p>
        <NewToken token={state.token} />
      </div>
    );
  }

  const connecting = state.step === "connecting";
  return (
    <div className="flex flex-col items-start gap-4">
      <button
        type="button"
        onClick={() => void connect()}
        disabled={connecting}
        className="button button-primary"
      >
        {connecting ? "Connecting…" : "Connect"}
      </button>
      {state.step === "ready" && state.failure && (
        <p role="alert" className="text-danger text-sm">
          {state.failure}
        </p>
      )}
      {state.step === "not-installed" && (
        <p role="alert" className="text-sm">
          The extension isn&apos;t in this browser. Install it in Chrome, reload
          this page and try again.
        </p>
      )}
    </div>
  );
}
