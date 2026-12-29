"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { askExtension, type ExtensionState } from "@/lib/extension";

const TEXT: Record<ExtensionState, string> = {
  connected:
    "Connected in this browser. To save a page, click the extension’s icon or press Alt+Shift+S.",
  "other-account":
    "The extension in this browser saves to a different account. Connect it to save here.",
  disconnected: "The extension is installed, but not connected yet.",
  unknown:
    "The extension didn’t answer. If you have it, update or reload it at chrome://extensions, then reload this page.",
  "not-installed":
    "The extension isn’t in this browser. Install it in Chrome, then reload this page.",
};

/** Whether the extension in this browser saves to this account, asked from the extension. */
export function ExtensionStatus({ userId }: { userId: string }) {
  const router = useRouter();
  // Null while asking for the first time.
  const [state, setState] = useState<ExtensionState | null>(null);

  useEffect(() => {
    let current = true;
    async function ask() {
      const answer = await askExtension(userId);
      if (current) setState(answer);
    }
    // Connecting happens in another tab, so ask again on coming back from it.
    function onFocus() {
      void ask();
      router.refresh();
    }
    void ask();
    window.addEventListener("focus", onFocus);
    return () => {
      current = false;
      window.removeEventListener("focus", onFocus);
    };
  }, [userId, router]);

  const connected = state === "connected";
  return (
    <div className="border-line flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4">
      <p role="status" className="flex min-w-0 flex-1 basis-64 gap-3">
        <span
          aria-hidden
          className={`mt-2 size-2 shrink-0 rounded-full border ${connected ? "border-success bg-success" : "border-control-line"}`}
        />
        {state ? TEXT[state] : "Checking the extension…"}
      </p>
      {state && !connected && state !== "not-installed" && (
        <Link href="/extension/connect" className="button button-primary">
          Connect
        </Link>
      )}
    </div>
  );
}
