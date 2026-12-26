import {
  ApiError,
  describeImport,
  importBookmarks,
  type ImportProgress,
} from "@sb/shared";
import { useState } from "react";
import { APP_URL } from "../../lib/app-url";
import { flattenBookmarks } from "../../lib/chrome-bookmarks";
import { getApi } from "../../lib/connection";

type State =
  | { status: "idle" }
  | { status: "importing"; progress?: ImportProgress }
  | { status: "done" | "error"; text: string };

export function ImportBookmarks() {
  const [state, setState] = useState<State>({ status: "idle" });

  async function run() {
    // First, because Chrome only shows its question in direct answer to a click.
    const allowed = await browser.permissions.request({
      permissions: ["bookmarks"],
    });
    if (!allowed) {
      setState({
        status: "error",
        text: "Chrome needs your permission to read your bookmarks.",
      });
      return;
    }

    setState({ status: "importing" });
    let saved = 0;
    try {
      const api = await getApi();
      if (!api) {
        // Disconnected in another tab. The page is about to show Connect.
        setState({ status: "idle" });
        return;
      }
      const bookmarks = flattenBookmarks(await browser.bookmarks.getTree());
      const result = await importBookmarks(api, bookmarks, (progress) => {
        saved = progress.added;
        setState({ status: "importing", progress });
      });
      setState({ status: "done", text: describeImport(result) });
    } catch (error) {
      const text =
        error instanceof ApiError
          ? error.message
          : `Couldn't reach ${APP_URL}. Try again.`;
      setState({
        status: "error",
        text:
          saved > 0
            ? `${text} ${saved.toLocaleString("en")} were added. Import again to add the rest.`
            : text,
      });
    }
  }

  const importing = state.status === "importing";
  return (
    <section aria-labelledby="import">
      <h2 id="import">Import Chrome bookmarks</h2>
      <p className="muted">
        Bookmarks keep their title and date, and their folders become tags.
        Pages you&apos;ve already saved don&apos;t change.
      </p>
      <button type="button" disabled={importing} onClick={() => void run()}>
        {importing ? "Importing…" : "Import bookmarks"}
      </button>
      {importing && state.progress && (
        <progress
          aria-label="Bookmarks imported"
          value={state.progress.done}
          max={state.progress.total}
        />
      )}
      {state.status === "done" && <p role="status">{state.text}</p>}
      {state.status === "error" && (
        <p role="alert" className="error">
          {state.text}
        </p>
      )}
    </section>
  );
}
