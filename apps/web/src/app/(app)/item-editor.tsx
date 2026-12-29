"use client";

import {
  ApiClient,
  ApiError,
  type Item,
  MAX_LENGTH,
  type UpdateItemInput,
} from "@sb/shared";
import { useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useActionState,
  useContext,
  useState,
} from "react";
import { SubmitButton } from "@/components/submit-button";
import { changesOf } from "@/lib/item-changes";
import { completeTags } from "@/lib/typed-tags";

const api = new ApiClient();

type Mode = "view" | "edit" | "closed";

const EditorContext = createContext<{
  mode: Mode;
  setMode: (mode: Mode) => void;
} | null>(null);

/** Shows its children, or a form in their place while the save is being edited. */
export function ItemEditor({
  item,
  children,
}: {
  item: Item;
  children: ReactNode;
}) {
  const [mode, setMode] = useState<Mode>("view");
  return (
    <EditorContext value={{ mode, setMode }}>
      {mode === "edit" ? (
        <EditForm item={item} close={() => setMode("closed")} />
      ) : (
        children
      )}
    </EditorContext>
  );
}

/** Opens the form. Has to be inside an `ItemEditor`. */
export function EditButton({ name }: { name: string }) {
  const editor = useContext(EditorContext);
  return (
    <button
      type="button"
      // The form took the button's place, so give keyboard users their place back.
      autoFocus={editor?.mode === "closed"}
      onClick={() => editor?.setMode("edit")}
      aria-label={`Edit ${name}`}
      className="button button-quiet"
    >
      Edit
    </button>
  );
}

interface FormState {
  /** What was typed, put back if it fails. */
  typed: { title: string; note: string; tags: string };
  failure?: string;
}

function EditForm({ item, close }: { item: Item; close: () => void }) {
  const router = useRouter();
  // What the form started from: the list reloads itself while the form is open.
  const [original] = useState(item);

  const [{ typed, failure }, action] = useActionState(
    async (_: FormState, form: FormData): Promise<FormState> => {
      const typed = {
        title: String(form.get("title") ?? ""),
        note: String(form.get("note") ?? ""),
        tags: String(form.get("tags") ?? ""),
      };
      const changes: UpdateItemInput = changesOf(original, {
        ...typed,
        tags: completeTags(typed.tags),
      });
      try {
        if (Object.keys(changes).length > 0) {
          await api.updateItem(original.id, changes);
          router.refresh();
        }
        close();
        return { typed };
      } catch (error) {
        const failure =
          error instanceof ApiError
            ? error.message
            : "Couldn't reach the server. Try again.";
        return { typed, failure };
      }
    },
    {
      typed: {
        title: original.title ?? "",
        note: original.note ?? "",
        tags: original.tags.join(", "),
      },
    },
  );

  return (
    <form
      action={action}
      aria-label="Edit this save"
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
      }}
      className="flex w-full min-w-0 flex-col gap-3"
    >
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Title
        <input
          name="title"
          autoFocus
          autoComplete="off"
          maxLength={MAX_LENGTH.title}
          placeholder={original.url ? "Empty shows the address" : undefined}
          defaultValue={typed.title}
          className="field font-normal"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Note
        <textarea
          name="note"
          rows={original.source === "note" ? 6 : 3}
          maxLength={MAX_LENGTH.note}
          defaultValue={typed.note}
          className="field font-normal"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Tags
        <input
          name="tags"
          autoComplete="off"
          placeholder="Separate with commas"
          defaultValue={typed.tags}
          className="field font-normal"
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton pendingLabel="Saving…">Save changes</SubmitButton>
        <button type="button" onClick={close} className="button button-quiet">
          Cancel
        </button>
        {failure && (
          <p role="alert" className="text-danger text-sm">
            {failure}
          </p>
        )}
      </div>
    </form>
  );
}
