"use client";

import { ApiClient, ApiError } from "@sb/shared";
import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { formatDate } from "@/components/local-date";
import { SubmitButton } from "@/components/submit-button";
import { completeTags } from "@/lib/typed-tags";
import { completeUrl } from "@/lib/typed-url";

const api = new ApiClient();

interface FormState {
  /** Changes after each save, which empties the form. */
  saves: number;
  /** What was typed, put back if the save fails. */
  typed: { url: string; note: string; tags: string };
  message?: { kind: "done" | "error"; text: string };
}

const EMPTY = { url: "", note: "", tags: "" };

export function SaveForm() {
  const router = useRouter();

  const [state, action] = useActionState(
    async (previous: FormState, form: FormData): Promise<FormState> => {
      const typed = {
        url: String(form.get("url") ?? ""),
        note: String(form.get("note") ?? ""),
        tags: String(form.get("tags") ?? ""),
      };
      try {
        const { item, duplicate } = await api.saveItem({
          url: completeUrl(typed.url) || undefined,
          note: typed.note,
          tags: completeTags(typed.tags),
        });
        router.refresh();
        return {
          saves: previous.saves + 1,
          typed: EMPTY,
          message: {
            kind: "done",
            text: duplicate
              ? alreadySaved(item.savedAt, typed.note.trim() !== "")
              : item.url
                ? "Saved. It’s being read now, so you can soon search what’s in it."
                : "Saved.",
          },
        };
      } catch (error) {
        const text =
          error instanceof ApiError
            ? error.message
            : "Couldn't reach the server. Try again.";
        return { ...previous, typed, message: { kind: "error", text } };
      }
    },
    { saves: 0, typed: EMPTY },
  );

  return (
    <form
      action={action}
      key={state.saves}
      className="border-line flex flex-col gap-3 rounded-xl border p-4"
    >
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Link
        <input
          name="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://"
          defaultValue={state.typed.url}
          className="field font-normal"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Note
        <textarea
          name="note"
          rows={2}
          maxLength={10_000}
          placeholder="Why it matters, or a note on its own"
          defaultValue={state.typed.note}
          className="field font-normal"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Tags
        <input
          name="tags"
          autoComplete="off"
          placeholder="Separate with commas"
          defaultValue={state.typed.tags}
          className="field font-normal"
        />
      </label>
      <div className="flex items-center gap-4">
        <SubmitButton pendingLabel="Saving…">Save</SubmitButton>
        {state.message && (
          <p
            role={state.message.kind === "error" ? "alert" : "status"}
            className={`text-sm ${state.message.kind === "error" ? "text-danger" : "text-muted"}`}
          >
            {state.message.text}
          </p>
        )}
      </div>
    </form>
  );
}

function alreadySaved(savedAt: string, hasNote: boolean): string {
  const date = formatDate(savedAt);
  return hasNote
    ? `Already saved on ${date}. Your note is on it.`
    : `Already saved on ${date}.`;
}
