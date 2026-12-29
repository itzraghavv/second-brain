"use client";

import { useRef, useState, type PointerEvent } from "react";
import styles from "./welcome.module.css";

type Point = { x: number; y: number };

type Scrap = Point & {
  id: string;
  kind: "article" | "post" | "video" | "note" | "list";
  /** Degrees. */
  tilt: number;
  title?: string;
  /** The passage a search finds, and the text around it. */
  before?: string;
  match: string;
  after?: string;
};

/** Made-up saves. `x` and `y` are percentages of the pile. Later ones lie on top. */
const SCRAPS: Scrap[] = [
  {
    id: "bookmarks",
    kind: "list",
    x: 62,
    y: 53,
    tilt: 8,
    title: "Bookmarks bar",
    before:
      "Udaipur by rail / Fig tree care / Lighting on no budget / untitled / untitled (2) / ",
    match: "Weeknight sambar",
  },
  {
    id: "cache",
    kind: "post",
    x: 27,
    y: 1,
    tilt: 3,
    title: "someone on X",
    match: "We deleted the cache and the site got faster.",
    after: " Two years of config, gone in one afternoon.",
  },
  {
    id: "pooler",
    kind: "article",
    x: 0,
    y: 11,
    tilt: -6,
    title: "Why your database needs a pooler",
    before: "Opening a connection is slow. ",
    match: "A pooler keeps a few open and hands them out",
    after: ", like a cloakroom with twenty hangers and a thousand coats.",
  },
  {
    id: "guitar",
    kind: "video",
    x: 56,
    y: 9,
    tilt: 5,
    title: "How to practise a hard passage",
    before: "12:34 ",
    match: "Play it so slowly that you can’t make a mistake.",
  },
  {
    id: "sourdough",
    kind: "article",
    x: 31,
    y: 54,
    tilt: -3,
    title: "Sourdough for beginners",
    match: "If the dough springs back slowly when you press it, it’s ready.",
    after: " If it springs back at once, give it another half hour.",
  },
  {
    id: "coats",
    kind: "note",
    x: 5,
    y: 60,
    tilt: -9,
    before: "that article??? the one with ",
    match: "the coats",
  },
  {
    id: "priya",
    kind: "note",
    x: 36,
    y: 27,
    tilt: 4,
    before: "ask Priya about the ",
    match: "pgbouncer settings",
    after: " she used!!",
  },
];

const SEARCHES = [
  { query: "why databases need a waiting room", finds: "pooler" },
  { query: "practising guitar slowly", finds: "guitar" },
  { query: "is the bread ready", finds: "sourdough" },
  { query: "priya settings", finds: "priya" },
];

/** A search moves the scrap it finds here, and the others to the right edge. */
const FOUND_AT: Point = { x: 14, y: 22 };

/** A pile of saves to drag around or search. The searches are examples with fixed answers. */
export function Pile() {
  const heap = useRef<HTMLDivElement>(null);
  const [found, setFound] = useState<string | null>(null);
  const [dragged, setDragged] = useState<Record<string, Point>>({});
  const [held, setHeld] = useState<string | null>(null);
  /** Scraps that were picked up, the latest one last. */
  const [pickedUp, setPickedUp] = useState<string[]>([]);
  const grip = useRef<Point>({ x: 0, y: 0 });

  function tidy(next: string | null) {
    setFound(next);
    setDragged({});
    setPickedUp([]);
  }

  function place(scrap: Scrap, index: number): Point {
    if (dragged[scrap.id]) return dragged[scrap.id];
    if (found === null) return scrap;
    if (found === scrap.id) return FOUND_AT;
    return { x: 74 + (index % 3) * 7, y: scrap.y };
  }

  /** Where the pointer is, in percentages of the pile. */
  function pointer(event: PointerEvent): Point {
    const box = heap.current!.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) / box.width) * 100,
      y: ((event.clientY - box.top) / box.height) * 100,
    };
  }

  function pickUp(event: PointerEvent, id: string, at: Point) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { x, y } = pointer(event);
    grip.current = { x: x - at.x, y: y - at.y };
    setHeld(id);
    setPickedUp((ids) => [...ids.filter((other) => other !== id), id]);
  }

  function drag(event: PointerEvent, id: string) {
    if (held !== id) return;
    const { x, y } = pointer(event);
    const at = { x: x - grip.current.x, y: y - grip.current.y };
    setDragged((points) => ({ ...points, [id]: at }));
  }

  const result = SCRAPS.find((scrap) => scrap.id === found);

  return (
    <div>
      <div ref={heap} className={styles.heap}>
        {SCRAPS.map((scrap, index) => {
          const at = place(scrap, index);
          const isFound = found === scrap.id;
          const lift = pickedUp.indexOf(scrap.id);
          return (
            <article
              key={scrap.id}
              className={`${styles.scrap} ${styles[scrap.kind]}`}
              data-found={isFound || undefined}
              data-held={held === scrap.id || undefined}
              style={{
                left: `${at.x}%`,
                top: `${at.y}%`,
                zIndex: isFound
                  ? 2 * SCRAPS.length
                  : lift === -1
                    ? index
                    : SCRAPS.length + lift,
                rotate: isFound ? "0deg" : `${scrap.tilt}deg`,
              }}
              onPointerDown={(event) => pickUp(event, scrap.id, at)}
              onPointerMove={(event) => drag(event, scrap.id)}
              onLostPointerCapture={() => setHeld(null)}
            >
              {scrap.kind === "video" && <Thumbnail />}
              {scrap.title && <b>{scrap.title}</b>}
              <p>
                {scrap.before}
                <mark>{scrap.match}</mark>
                {scrap.after}
              </p>
            </article>
          );
        })}
      </div>
      <div className={styles.search}>
        <p aria-live="polite">
          {result
            ? `Found: ${result.title ?? "your sticky note"}`
            : "Try a half-memory:"}
        </p>
        <div>
          {SEARCHES.map(({ query, finds }) => (
            <button
              key={query}
              type="button"
              aria-pressed={found === finds}
              onClick={() => tidy(finds)}
            >
              {query}
            </button>
          ))}
          <button type="button" onClick={() => tidy(null)}>
            Mess it up again
          </button>
        </div>
      </div>
    </div>
  );
}

function Thumbnail() {
  return (
    <svg viewBox="0 0 270 150" aria-hidden="true">
      <path d="M0 0h270v150H0z" fill="#6d7072" />
      <path d="M0 150V96q70-30 140-8t130-20v82Z" fill="#46494b" />
      <circle cx="196" cy="42" r="20" fill="#b9bcbd" />
      <path d="M92 150c0-38 16-52 40-52s40 14 40 52Z" fill="#1c1d1e" />
      <circle cx="132" cy="78" r="19" fill="#1c1d1e" />
      <path d="M112 54v42l38-21Z" fill="#fff" />
    </svg>
  );
}
