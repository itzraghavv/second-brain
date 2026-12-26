import type { Metadata } from "next";
import { Suspense } from "react";
import { signInWithGitHub } from "@/app/auth/actions";
import { authErrorMessage } from "@/lib/auth-errors";
import { safeNext } from "@/lib/safe-next";
import { MagicLinkForm } from "./magic-link-form";
import { SubmitButton } from "@/components/submit-button";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-col gap-6 px-6 pt-[18vh] pb-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Second Brain</h1>
        <p className="text-muted">Sign in to reach your saves.</p>
      </div>
      <Suspense>
        <SignIn searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

async function SignIn({
  searchParams,
}: Pick<PageProps<"/login">, "searchParams">) {
  const params = await searchParams;
  const next = safeNext(params.next);

  return (
    <div className="flex flex-col gap-6">
      {typeof params.error === "string" && (
        <p role="alert" className="text-danger text-sm">
          {authErrorMessage(params.error)}
        </p>
      )}
      <form action={signInWithGitHub}>
        <input type="hidden" name="next" value={next} />
        <SubmitButton pendingLabel="Opening GitHub…" className="w-full">
          Continue with GitHub
        </SubmitButton>
      </form>
      <div className="text-muted flex items-center gap-3 text-sm">
        <span className="border-line flex-1 border-t" />
        or
        <span className="border-line flex-1 border-t" />
      </div>
      <MagicLinkForm next={next} />
    </div>
  );
}
