"use client";

import { useSearchParams } from "next/navigation";
import { type FormEvent, useRef } from "react";
import {
  hasFilters,
  NO_FILTERS,
  parseSearchQuery,
  searchHref,
  type SearchQuery,
  toSearchInput,
} from "@/lib/search-query";
import { useSearch } from "../use-search";
import { DebugSummary } from "./debug";
import { Filters } from "./filters";
import { Result } from "./result";

/** The address holds the whole search, so it can be reloaded, bookmarked and gone back to. */
export function SearchView({ allTags }: { allTags: string[] }) {
  const query = parseSearchQuery(useSearchParams());
  const box = useRef<HTMLInputElement>(null);
  const { response, error, pending, retry } = useSearch(
    query.q ? toSearchInput(query) : null,
  );

  function change(changes: Partial<SearchQuery>) {
    // A filter also takes along what was typed but not searched for yet.
    const q = box.current?.value.trim() ?? query.q;
    const href = searchHref({ ...query, q, ...changes });
    // Next.js passes this on to useSearchParams, without asking the server for the page.
    if (href !== searchHref(query)) window.history.pushState(null, "", href);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    change({});
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <form role="search" onSubmit={submit} className="flex gap-2">
          <input
            // Starts over when the address changes, for example after going back.
            key={query.q}
            ref={box}
            type="search"
            name="q"
            aria-label="Search your saves"
            placeholder="Describe what you're looking for"
            autoComplete="off"
            autoFocus
            maxLength={500}
            defaultValue={query.q}
            className="field"
          />
          <button type="submit" className="button button-primary">
            Search
          </button>
        </form>
        <Filters query={query} allTags={allTags} onChange={change} />
      </div>

      <section aria-label="Results" aria-busy={pending}>
        <p role="status" className="sr-only">
          {pending
            ? "Searching"
            : response && `${response.results.length} results`}
        </p>
        {error ? (
          <div role="alert" className="flex flex-col items-start gap-3">
            <p className="text-danger">{error}</p>
            <button
              type="button"
              onClick={retry}
              className="button button-secondary"
            >
              Try again
            </button>
          </div>
        ) : response ? (
          <div
            className={`flex flex-col gap-4 transition-opacity ${pending ? "opacity-50" : ""}`}
          >
            {response.notice && (
              <p className="border-line bg-surface rounded-lg border px-3 py-2 text-sm">
                {response.notice}
              </p>
            )}
            {query.debug && <DebugSummary response={response} />}
            {response.results.length > 0 ? (
              <ol>
                {response.results.map((result) => (
                  <Result
                    key={result.itemId}
                    result={result}
                    searchId={response.searchId}
                  />
                ))}
              </ol>
            ) : hasFilters(query) ? (
              <div className="flex flex-col items-start gap-3">
                <p className="text-muted">
                  Nothing matches with these filters.
                </p>
                <button
                  type="button"
                  onClick={() => change(NO_FILTERS)}
                  className="button button-secondary"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <p className="text-muted">
                Nothing matches. Saves can be found once they have been
                processed.
              </p>
            )}
          </div>
        ) : (
          <p className="text-muted">
            {pending
              ? "Searching…"
              : "Use the words you remember, or say what it was about."}
          </p>
        )}
      </section>
    </div>
  );
}
