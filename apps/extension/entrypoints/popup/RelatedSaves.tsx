import { type Item, itemName } from "@sb/shared";
import { useEffect, useState } from "react";

import { APP_URL } from "../../lib/app-url";
import { getApi } from "../../lib/connection";
import { findRelated, type Related } from "../../lib/related";

const MESSAGES: Record<Exclude<Related["kind"], "found">, string> = {
  none: "Nothing you saved before is close to this yet.",
  failed: "This page couldn’t be processed, so related saves can’t be found.",
  slow: "Still processing. Related saves will be on the save’s own page.",
  gone: "This turned out to be a page you had saved before, so the two were merged.",
  disconnected: "Reconnect the extension to see related saves.",
};

/** What the user saved before that is close to the page they just saved. */
export function RelatedSaves({ item }: { item: Item }) {
  // Null while looking.
  const [related, setRelated] = useState<Related | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void getApi()
      .then((api) => findRelated(api, item, controller.signal))
      .then((result) => {
        if (!controller.signal.aborted) setRelated(result);
      });
    return () => controller.abort();
  }, [item]);

  return (
    <section aria-labelledby="related" aria-live="polite">
      <h2 id="related">Related saves</h2>
      {related?.kind === "found" ? (
        <ul>
          {related.items.map((other) => (
            <li key={other.id}>
              <a
                // A note has no address of its own, so open its page in the app.
                href={other.url ?? `${APP_URL}/items/${other.id}`}
                target="_blank"
                rel="noreferrer"
                className="clamp"
              >
                {itemName(other)}
              </a>
              {other.url && (
                <span className="muted">
                  {other.site ?? new URL(other.url).hostname}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">
          {related ? MESSAGES[related.kind] : "Looking for related saves…"}
        </p>
      )}
    </section>
  );
}
