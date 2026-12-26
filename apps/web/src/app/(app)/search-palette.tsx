"use client";

import { itemName } from "@sb/shared";
import { useRouter } from "next/navigation";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { searchHref } from "@/lib/search-query";
import { formatMoment, MarkedPassage, resultLink } from "./result-parts";
import { useSearch } from "./use-search";

/** Each search is logged and may cost an embedding, so wait for a pause in the typing. */
const TYPING_PAUSE_MS = 300;
const MIN_LENGTH = 2;

/** The search button in the header, and what it opens. Ctrl+K opens it too, or ⌘K on a Mac. */
export function SearchPalette() {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const isMac = useIsMac();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      // On a Mac, Ctrl+K already means something in text fields.
      const modifier = isMac
        ? event.metaKey && !event.ctrlKey
        : event.ctrlKey && !event.metaKey;
      if (!modifier || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      if (!event.repeat) setOpen((wasOpen) => !wasOpen);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isMac]);

  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-keyshortcuts={isMac ? "Meta+K" : "Control+K"}
        className="button button-secondary text-muted gap-3 px-3"
      >
        Search
        <kbd className="hidden font-sans text-xs sm:inline">
          {isMac ? "⌘K" : "Ctrl K"}
        </kbd>
      </button>
      <dialog
        ref={dialog}
        aria-label="Search your saves"
        onClose={() => setOpen(false)}
        // The content fills the dialog, so a click on the dialog itself is on the backdrop.
        onClick={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}
        className="border-line bg-background text-foreground mx-auto mt-[12vh] w-[min(40rem,calc(100vw-2rem))] max-w-none rounded-xl border p-0 shadow-2xl backdrop:bg-black/40"
      >
        {open && <Palette onDone={() => setOpen(false)} />}
      </dialog>
    </>
  );
}

function Palette({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const [text, setText] = useState("");
  /** The option chosen with the arrow keys, if any. */
  const [chosen, setChosen] = useState<number>();
  const list = useRef<HTMLDivElement>(null);

  const q = text.trim();
  const { response, error, pending } = useSearch(
    q.length >= MIN_LENGTH ? { q } : null,
    TYPING_PAUSE_MS,
  );
  const results = response?.results ?? [];
  // After the results comes "See all results".
  const optionCount = q ? results.length + 1 : 0;
  // Results of an earlier search stay visible, but Enter must not open one by surprise.
  const active =
    chosen !== undefined && chosen < optionCount
      ? chosen
      : pending
        ? results.length
        : 0;

  function choose(index: number) {
    setChosen(index);
    optionAt(index)?.scrollIntoView({ block: "nearest" });
  }

  function optionAt(index: number) {
    return list.current?.querySelectorAll<HTMLElement>("[role=option]")[index];
  }

  function onKeyDown(event: ReactKeyboardEvent) {
    // Enter and the arrows also pick a word while typing Japanese or Chinese.
    if (event.nativeEvent.isComposing || optionCount === 0) return;
    if (event.key === "ArrowDown") choose((active + 1) % optionCount);
    else if (event.key === "ArrowUp")
      choose((active - 1 + optionCount) % optionCount);
    else if (event.key === "Enter") optionAt(active)?.click();
    else return;
    event.preventDefault();
  }

  const optionProps = (index: number) => ({
    id: `palette-${index}`,
    role: "option",
    "aria-selected": index === active,
    tabIndex: -1,
    className:
      "flex flex-col gap-0.5 rounded-lg px-3 py-2 hover:bg-surface aria-selected:bg-surface aria-selected:outline aria-selected:outline-control-line",
  });
  const allHref = searchHref({ q });

  return (
    <div className="flex max-h-[70vh] flex-col">
      <input
        type="text"
        role="combobox"
        aria-label="Search your saves"
        aria-expanded={optionCount > 0}
        aria-controls="palette-options"
        aria-activedescendant={
          optionCount > 0 ? `palette-${active}` : undefined
        }
        aria-autocomplete="list"
        placeholder="Describe what you're looking for"
        autoComplete="off"
        autoFocus
        maxLength={500}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setChosen(undefined);
        }}
        onKeyDown={onKeyDown}
        className="border-line w-full border-b bg-transparent px-4 py-3.5 outline-none"
      />
      <p role="status" className="sr-only">
        {pending
          ? "Searching"
          : response && `${response.results.length} results`}
      </p>
      {error && (
        <p role="alert" className="text-danger px-4 pt-3 text-sm">
          {error}
        </p>
      )}
      {response?.notice && (
        <p className="text-muted px-4 pt-3 text-sm">{response.notice}</p>
      )}
      <div
        ref={list}
        id="palette-options"
        role="listbox"
        aria-label="Results"
        aria-busy={pending}
        className={optionCount > 0 ? "overflow-y-auto p-2" : "hidden"}
      >
        {results.map((result, index) => (
          <a
            key={result.itemId}
            {...resultLink(result, response?.searchId ?? null)}
            {...optionProps(index)}
            onClick={onDone}
          >
            <span className="truncate font-medium">{itemName(result)}</span>
            {result.passage && (
              <span
                className={`text-muted line-clamp-2 text-sm wrap-anywhere ${pending ? "opacity-50" : ""}`}
              >
                {result.moment && `${formatMoment(result.moment)} · `}
                <MarkedPassage passage={result.passage} />
              </span>
            )}
          </a>
        ))}
        {optionCount > 0 && (
          <a
            href={allHref}
            {...optionProps(results.length)}
            onClick={(event) => {
              // Leave opening it in a new tab to the browser.
              if (event.metaKey || event.ctrlKey || event.shiftKey) return;
              event.preventDefault();
              router.push(allHref);
              onDone();
            }}
          >
            <span className="truncate text-sm">
              Search and filter for “{q}”
            </span>
          </a>
        )}
      </div>
    </div>
  );
}

function useIsMac(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => /mac|iphone|ipad/i.test(navigator.platform),
    () => false,
  );
}
