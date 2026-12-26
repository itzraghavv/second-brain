import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/auth/actions";
import { SubmitButton } from "@/components/submit-button";
import { requireUser } from "@/server/auth";
import { SearchPalette } from "./search-palette";

/** Everything in this folder is for signed-in users. Each page still checks the user. */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="border-line border-b">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between gap-2 px-4 sm:gap-4">
          <Link href="/" className="shrink-0 font-semibold tracking-tight">
            Second Brain
          </Link>
          <SearchPalette />
          <Suspense>
            <Account />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">
        {children}
      </main>
    </>
  );
}

async function Account() {
  const user = await requireUser();
  return (
    <div className="flex min-w-0 items-center gap-1 text-sm">
      <span className="text-muted mr-2 hidden truncate sm:inline">
        {user.email}
      </span>
      <Link href="/settings" className="button button-quiet">
        Settings
      </Link>
      <form action={signOut}>
        <SubmitButton variant="quiet" pendingLabel="Signing out…">
          Sign out
        </SubmitButton>
      </form>
    </div>
  );
}
