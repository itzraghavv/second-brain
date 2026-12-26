"use client";

import { ApiClient, ApiError } from "@sb/shared";
import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { NewToken } from "@/components/new-token";
import { SubmitButton } from "@/components/submit-button";

const api = new ApiClient();

interface FormState {
  created?: { id: string; token: string };
  failure?: string;
  /** What was typed, put back if it fails. */
  name: string;
}

export function CreateTokenForm() {
  const router = useRouter();

  const [state, action] = useActionState(
    async (previous: FormState, form: FormData): Promise<FormState> => {
      const name = String(form.get("name") ?? "");
      try {
        const { id, token } = await api.createToken({ name });
        router.refresh();
        return { created: { id, token }, name: "" };
      } catch (error) {
        const failure =
          error instanceof ApiError
            ? error.message
            : "Couldn't reach the server. Try again.";
        return { ...previous, failure, name };
      }
    },
    { name: "" },
  );

  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-col gap-1.5">
        <label htmlFor="token-name" className="text-sm font-medium">
          Name
        </label>
        <div className="flex gap-2">
          <input
            id="token-name"
            name="name"
            required
            maxLength={100}
            autoComplete="off"
            placeholder="Where you'll use it, such as Work laptop"
            defaultValue={state.name}
            className="field"
          />
          <SubmitButton variant="secondary" pendingLabel="Creating…">
            Create token
          </SubmitButton>
        </div>
      </form>
      {state.failure && (
        <p role="alert" className="text-danger text-sm">
          {state.failure}
        </p>
      )}
      {state.created && (
        <NewToken key={state.created.id} token={state.created.token} />
      )}
    </div>
  );
}
