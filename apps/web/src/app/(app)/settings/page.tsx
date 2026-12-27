import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LocalDate } from "@/components/local-date";
import { requireAuth } from "@/server/auth";
import { listTokens } from "@/server/tokens";
import { CreateTokenForm } from "./create-token-form";
import { RevokeButton } from "./revoke-button";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <section aria-labelledby="tokens" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 id="tokens" className="text-xl font-semibold tracking-tight">
            Extension tokens
          </h2>
          <Link href="/extension/connect" className="button button-primary">
            Connect the extension
          </Link>
        </div>
        <p className="text-muted">
          The Chrome extension uses a token to save to your account. Revoke one
          to stop it from working.
        </p>
        <Suspense fallback={<p className="text-muted">Loading your tokens…</p>}>
          <Tokens />
        </Suspense>
      </section>
      <section aria-labelledby="new-token" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="new-token" className="font-semibold">
            Create a token by hand
          </h2>
          <p className="text-muted text-sm">
            Only needed if Connect doesn&apos;t work. Paste the token into the
            extension&apos;s options.
          </p>
        </div>
        <CreateTokenForm />
      </section>
      <section aria-labelledby="bookmarks" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 id="bookmarks" className="text-xl font-semibold tracking-tight">
            Bookmarks
          </h2>
          <Link href="/import" className="button button-secondary">
            Import bookmarks
          </Link>
        </div>
        <p className="text-muted">
          Bring in the bookmarks you already have in your browser.
        </p>
      </section>
    </div>
  );
}

async function Tokens() {
  const { tokens } = await listTokens(await requireAuth());

  if (tokens.length === 0) {
    return <p className="py-4">No tokens yet.</p>;
  }
  return (
    <ul>
      {tokens.map((token) => (
        <li
          key={token.id}
          className="border-line flex items-center justify-between gap-4 border-b py-3 last:border-b-0"
        >
          <div className="min-w-0">
            <p className="font-medium wrap-anywhere">{token.name}</p>
            <p className="text-muted text-sm">
              Created <LocalDate iso={token.createdAt} />
              {" · "}
              {token.lastUsedAt ? (
                <>
                  Last used <LocalDate iso={token.lastUsedAt} />
                </>
              ) : (
                "Never used"
              )}
            </p>
          </div>
          <RevokeButton id={token.id} name={token.name} />
        </li>
      ))}
    </ul>
  );
}
