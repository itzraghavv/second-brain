import type { TokenList } from "@sb/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LocalDate } from "@/components/local-date";
import { requireAuth } from "@/server/auth";
import { listTokens } from "@/server/tokens";
import { CreateTokenForm } from "./create-token-form";
import { ExtensionStatus } from "./extension-status";
import { RevokeButton } from "./revoke-button";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <section aria-labelledby="extension" className="flex flex-col gap-4">
        <h2 id="extension" className="text-xl font-semibold tracking-tight">
          Chrome extension
        </h2>
        <Suspense fallback={<p className="text-muted">Loading…</p>}>
          <Extension />
        </Suspense>
        <details>
          <summary className="cursor-pointer text-sm font-medium">
            Connect with a token instead
          </summary>
          <div className="flex flex-col gap-4 pt-4">
            <p className="text-muted text-sm">
              Only needed if Connect doesn&apos;t work. Paste the token into the
              extension&apos;s options.
            </p>
            <CreateTokenForm />
          </div>
        </details>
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

async function Extension() {
  const auth = await requireAuth();
  const { tokens } = await listTokens(auth);
  return (
    <>
      <ExtensionStatus userId={auth.userId} />
      {tokens.length > 0 && <Tokens tokens={tokens} />}
    </>
  );
}

function Tokens({ tokens }: TokenList) {
  return (
    <div>
      <h3 className="font-medium">Browsers with access</h3>
      <p className="text-muted text-sm">
        Each time you connect, a browser gets a token of its own. Revoke a token
        to disconnect that browser.
      </p>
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
                  "Not used yet"
                )}
              </p>
            </div>
            <RevokeButton id={token.id} name={token.name} />
          </li>
        ))}
      </ul>
    </div>
  );
}
