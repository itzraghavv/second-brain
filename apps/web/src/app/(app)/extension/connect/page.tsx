import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/server/auth";
import { ConnectButton } from "./connect-button";

export const metadata: Metadata = { title: "Connect the extension" };

/** The extension opens this page to get a token. */
export default function ConnectPage() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6 pt-[10vh]">
      <h1 className="text-2xl font-semibold tracking-tight">
        Connect the Chrome extension
      </h1>
      <Suspense>
        <Connect />
      </Suspense>
    </div>
  );
}

async function Connect() {
  const user = await requireUser();
  return (
    <>
      <p>
        The extension will save to <strong>{user.email}</strong>, and can see
        what you have saved.
      </p>
      <ConnectButton />
    </>
  );
}
