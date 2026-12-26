import type { Metadata } from "next";
import { Suspense } from "react";
import { requireAuth } from "@/server/auth";
import { listTags } from "@/server/items";
import { SearchView } from "./search-view";

export const metadata: Metadata = { title: "Search" };

export default function SearchPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xl font-semibold tracking-tight">Search</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Search />
      </Suspense>
    </div>
  );
}

/** The search itself runs in the browser, which knows the reader's time zone. */
async function Search() {
  return <SearchView allTags={await listTags(await requireAuth())} />;
}
