"use client";

import { useState } from "react";

/** Shows a token that was just created. It can't be shown again later. */
export function NewToken({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
    } catch {
      // The browser blocked it. The token is selectable, so it can be copied by hand.
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex gap-2">
        <input
          readOnly
          value={token}
          aria-label="Token"
          spellCheck={false}
          onFocus={(event) => event.target.select()}
          className="field font-mono text-sm"
        />
        <button
          type="button"
          onClick={() => void copy()}
          className="button button-secondary"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="text-muted text-sm">
        Copy it now. You won&apos;t be able to see it again.
      </p>
    </div>
  );
}
