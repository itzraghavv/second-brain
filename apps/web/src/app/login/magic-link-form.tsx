"use client";

import { useActionState } from "react";
import { sendMagicLink } from "@/app/auth/actions";
import { SubmitButton } from "@/components/submit-button";

export function MagicLinkForm({ next }: { next: string }) {
  const [state, action] = useActionState(sendMagicLink, { status: "idle" });

  if (state.status === "sent") {
    return (
      <p role="status" className="text-sm">
        We sent a sign-in link to <strong>{state.email}</strong>. Open it in
        this browser.
      </p>
    );
  }

  const failed = state.status === "error";
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Email
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          defaultValue={failed ? state.email : ""}
          aria-invalid={failed}
          aria-describedby={failed ? "email-error" : undefined}
          className="field font-normal"
        />
      </label>
      {failed && (
        <p id="email-error" role="alert" className="text-danger text-sm">
          {state.message}
        </p>
      )}
      <SubmitButton pendingLabel="Sending…" variant="secondary">
        Email me a sign-in link
      </SubmitButton>
    </form>
  );
}
