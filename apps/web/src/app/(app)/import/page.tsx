import type { Metadata } from "next";
import Link from "next/link";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Import bookmarks" };

const EXPORT_STEPS = [
  {
    browser: "Chrome, Edge or Brave",
    steps: "Open the bookmark manager, then ⋮ and Export bookmarks.",
  },
  {
    browser: "Firefox",
    steps:
      "Open Manage bookmarks, then Import and Backup and Export Bookmarks to HTML.",
  },
  {
    browser: "Safari",
    steps: "Choose File, Export, then Bookmarks.",
  },
];

export default function ImportPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-xl font-semibold tracking-tight">
          Import bookmarks
        </h1>
        <p className="text-muted">
          Bookmarks keep their title and date, and their folders become tags.
          Pages you&apos;ve already saved don&apos;t change.
        </p>
      </div>
      <ImportForm />
      <section aria-labelledby="export" className="flex flex-col gap-3">
        <h2 id="export" className="font-semibold">
          Getting the file from your browser
        </h2>
        <dl className="flex flex-col gap-3 text-sm">
          {EXPORT_STEPS.map(({ browser, steps }) => (
            <div key={browser}>
              <dt className="font-medium">{browser}</dt>
              <dd className="text-muted">{steps}</dd>
            </div>
          ))}
        </dl>
      </section>
      <Link href="/" className="button button-secondary self-start">
        Back to your saves
      </Link>
    </div>
  );
}
