import Link from "next/link";

export default function ItemNotFound() {
  return (
    <div className="flex flex-col items-start gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">
        This save isn&apos;t here
      </h1>
      <p className="text-muted">
        It was deleted, or it was the same page as another save and merged into
        that one.
      </p>
      <Link href="/" className="button button-secondary">
        See your saves
      </Link>
    </div>
  );
}
