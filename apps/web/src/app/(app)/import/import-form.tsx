"use client";

import {
  ApiClient,
  ApiError,
  describeImport,
  importBookmarks,
  type ImportProgress,
} from "@sb/shared";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { parseBookmarkFile } from "@/lib/bookmark-file";

const api = new ApiClient();

type Message = { kind: "done" | "error"; text: string };

export function ImportForm() {
  const router = useRouter();
  const [progress, setProgress] = useState<ImportProgress | null>(null);

  const [message, action, pending] = useActionState(
    async (_previous: Message | null, form: FormData): Promise<Message> => {
      setProgress(null);
      const file = form.get("file");
      if (!(file instanceof File) || file.size === 0) {
        return { kind: "error", text: "Choose a bookmarks file first." };
      }

      let saved = 0;
      try {
        // Read here, not on the server: exports hold every site's icon and can be too
        // big to upload, while the bookmarks themselves are small.
        const bookmarks = parseBookmarkFile(await file.text());
        if (bookmarks.length === 0) {
          return {
            kind: "error",
            text: "There are no bookmarks in that file. Choose the HTML file your browser exported.",
          };
        }
        const result = await importBookmarks(api, bookmarks, (progress) => {
          saved = progress.added;
          setProgress(progress);
        });
        return { kind: "done", text: describeImport(result) };
      } catch (error) {
        const text =
          error instanceof ApiError
            ? error.message
            : "Couldn't reach the server. Try again.";
        return {
          kind: "error",
          text:
            saved > 0
              ? `${text} ${saved.toLocaleString("en")} were added. Import the same file again to add the rest.`
              : text,
        };
      } finally {
        if (saved > 0) router.refresh();
      }
    },
    null,
  );

  return (
    <form
      action={action}
      className="border-line flex flex-col gap-3 rounded-xl border p-4"
    >
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Bookmarks file
        <input
          type="file"
          name="file"
          accept=".html,.htm,text/html"
          className="field font-normal file:mr-3 file:font-medium"
        />
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <SubmitButton pendingLabel="Importing…">Import</SubmitButton>
        {pending && progress && (
          <progress
            aria-label="Bookmarks imported"
            value={progress.done}
            max={progress.total}
          />
        )}
        {!pending && message && (
          <p
            role={message.kind === "error" ? "alert" : "status"}
            className={`text-sm ${message.kind === "error" ? "text-danger" : "text-muted"}`}
          >
            {message.text}
          </p>
        )}
      </div>
    </form>
  );
}
