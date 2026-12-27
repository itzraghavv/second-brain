import { countTokens } from "./tokens";

/** Sizes in tokens. */
export const CHUNK_SIZE = {
  /** Sections and paragraphs are packed together up to this size. */
  target: 400,
  /** A new section, or a paragraph that doesn't fit, only starts a chunk past this size. */
  min: 120,
  /** No chunk is larger. */
  max: 512,
  /** How much of a chunk is repeated at the start of the next one. */
  overlap: 60,
} as const;

/** More than this from one save would be a book. The rest is left out. */
export const MAX_CHUNKS = 300;

/** Whole sentences rarely add up to the overlap exactly, so allow a bit more. */
const MAX_OVERLAP = CHUNK_SIZE.overlap * 1.5;

/** The longest unit that still fits after a chunk that is too small to end. */
const MAX_UNIT = CHUNK_SIZE.max - CHUNK_SIZE.min;

/** Transcript lines are grouped into windows of at least this many seconds. */
const WINDOW_SECONDS = 60;

const MAX_HEADING_LENGTH = 200;

export interface TranscriptLine {
  text: string;
  /** Seconds from the start of the video. */
  start: number;
}

export interface ChunkInput {
  title?: string | null;
  /** The site's name or host. */
  site?: string | null;
  /** Paragraphs separated by a blank line, with headings marked "#", "##" or "###". */
  text?: string | null;
  /** For a video. Its chunks come after those of `text`, such as a description. */
  transcript?: TranscriptLine[];
  /** What the user selected and wrote. These get the first chunk to themselves. */
  selection?: string | null;
  note?: string | null;
}

export interface Chunk {
  position: number;
  heading: string | null;
  /** "title | site | heading", for the parts that are known. */
  context: string | null;
  text: string;
  /** Of `text` alone, without the context. */
  tokenCount: number;
  /** `t_start` is where the chunk begins in a video, in whole seconds. */
  metadata: { t_start?: number };
}

/** The smallest piece that is kept whole: a sentence, or one transcript line. */
interface Unit {
  /** The white space between this unit and the one before it. */
  lead: string;
  text: string;
  tokens: number;
  heading: string | null;
  start?: number;
}

/** A paragraph with the headings above it, or a window of transcript lines. */
interface Block {
  units: Unit[];
  startsSection: boolean;
}

/** Splits everything known about a save into the pieces that search works on. */
export function chunkItem(input: ChunkInput): {
  chunks: Chunk[];
  /** True if the save was too long and its end is missing. */
  truncated: boolean;
} {
  const ownWords = [input.selection, input.note].filter(Boolean).join("\n\n");
  const packed = [
    ...pack(textBlocks(ownWords)),
    ...pack(textBlocks(input.text ?? "")),
    ...pack(transcriptBlocks(input.transcript ?? [])),
  ];

  const chunks = packed.slice(0, MAX_CHUNKS).map((units, position): Chunk => {
    const text = joinUnits(units);
    // The repeated units at the start belong to the chunk before.
    const heading = units.find((unit) => !unit.repeated)?.heading ?? null;
    const start = units[0]?.start;
    return {
      position,
      heading,
      context:
        [input.title, input.site, heading].filter(Boolean).join(" | ") || null,
      text,
      tokenCount: countTokens(text),
      metadata: start === undefined ? {} : { t_start: Math.floor(start) },
    };
  });
  return { chunks, truncated: packed.length > MAX_CHUNKS };
}

/** What to embed for a chunk. The context says what a passage is about when it doesn't. */
export function embeddingText(chunk: Pick<Chunk, "context" | "text">): string {
  return chunk.context ? `${chunk.context}\n\n${chunk.text}` : chunk.text;
}

type PackedUnit = Unit & { repeated?: boolean };

/** Fills chunks with blocks in order, and repeats the end of each chunk in the next. */
function pack(blocks: Block[]): PackedUnit[][] {
  const all = blocks.flatMap((block) => block.units);
  if (all.length === 0) return [];
  if (sumTokens(all) <= CHUNK_SIZE.max) return [all];

  const chunks: PackedUnit[][] = [];
  let current: PackedUnit[] = [];
  let size = 0;
  let newSize = 0; // without the repeated units

  function add(unit: Unit) {
    current.push(unit);
    size += unit.tokens;
    newSize += unit.tokens;
  }
  function endChunk() {
    chunks.push(current);
    current = overlapOf(current);
    size = sumTokens(current);
    newSize = 0;
  }
  // A chunk below the minimum may grow past the target, but never past the maximum.
  function fits(tokens: number) {
    const limit = size < CHUNK_SIZE.min ? CHUNK_SIZE.max : CHUNK_SIZE.target;
    return size + tokens <= limit;
  }

  for (const { units, startsSection } of blocks) {
    const tokens = sumTokens(units);
    const isLong = tokens > CHUNK_SIZE.target;
    if (
      (startsSection && newSize >= CHUNK_SIZE.min) ||
      (!isLong && !fits(tokens) && size >= CHUNK_SIZE.min)
    ) {
      endChunk();
    }
    if (fits(tokens)) {
      units.forEach(add);
    } else {
      for (const unit of units) {
        if (!fits(unit.tokens)) endChunk();
        add(unit);
      }
    }
  }

  // Put a short ending in the chunk before it, if there is room.
  const previous = chunks.at(-1);
  if (
    previous &&
    size < CHUNK_SIZE.min &&
    sumTokens(previous) + newSize <= CHUNK_SIZE.max
  ) {
    previous.push(...current.filter((unit) => !unit.repeated));
  } else {
    chunks.push(current);
  }
  return chunks;
}

/** The last sentences of a chunk, or the end of its last sentence if that is a long one. */
function overlapOf(chunk: Unit[]): PackedUnit[] {
  const overlap: PackedUnit[] = [];
  let size = 0;
  for (const unit of chunk.toReversed()) {
    if (size >= CHUNK_SIZE.overlap || size + unit.tokens > MAX_OVERLAP) break;
    overlap.unshift({ ...unit, repeated: true });
    size += unit.tokens;
  }

  let last = chunk.at(-1);
  if (overlap.length === 0 && last) {
    while (last.tokens > MAX_OVERLAP) last = halve(last)[1];
    overlap.push({ ...last, repeated: true });
  }
  return overlap;
}

function textBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let heading: string | null = null;
  let headingUnits: Unit[] = []; // waiting for the paragraph below them

  for (const raw of text.replaceAll("\r\n", "\n").split(/\n\s*?\n/)) {
    const paragraph = raw.replace(/^\s*\n/, "").trimEnd();
    if (!paragraph.trim()) continue;

    const headingText = /^#{1,3} +(.+)$/.exec(paragraph)?.[1];
    if (headingText) {
      heading = headingText.slice(0, MAX_HEADING_LENGTH).toWellFormed();
      headingUnits.push(...textUnits(headingText, "\n\n", heading));
      continue;
    }
    blocks.push({
      units: [...headingUnits, ...textUnits(paragraph, "\n\n", heading)],
      startsSection: headingUnits.length > 0,
    });
    headingUnits = [];
  }
  if (headingUnits.length > 0) {
    blocks.push({ units: headingUnits, startsSection: true });
  }
  return blocks;
}

function transcriptBlocks(lines: TranscriptLine[]): Block[] {
  const blocks: Block[] = [];
  let windowStart = -Infinity;
  for (const line of lines) {
    const text = line.text.replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (line.start - windowStart >= WINDOW_SECONDS) {
      blocks.push({ units: [], startsSection: false });
      windowStart = line.start;
    }
    blocks.at(-1)?.units.push(...shortUnits(text, " ", null, line.start));
  }
  return blocks;
}

const sentences = new Intl.Segmenter("en", { granularity: "sentence" });

function textUnits(text: string, lead: string, heading: string | null): Unit[] {
  const units: Unit[] = [];
  for (const { segment } of sentences.segment(text)) {
    const sentence = segment.trimEnd();
    if (sentence) units.push(...shortUnits(sentence, lead, heading));
    const space = segment.slice(sentence.length);
    if (sentence) lead = space.includes("\n") ? "\n" : space && " ";
  }
  return units;
}

/** One unit, or several if the text is too long for one. */
function shortUnits(
  text: string,
  lead: string,
  heading: string | null,
  start?: number,
): Unit[] {
  const queue = [makeUnit(text, lead, heading, start)];
  const units: Unit[] = [];
  for (let next = queue.pop(); next; next = queue.pop()) {
    if (next.tokens <= MAX_UNIT) units.push(next);
    else queue.push(...halve(next).toReversed());
  }
  return units;
}

function makeUnit(
  text: string,
  lead: string,
  heading: string | null,
  start?: number,
): Unit {
  return { lead, text, tokens: countTokens(lead + text), heading, start };
}

/** Cuts a unit near its middle, at white space if there is any close by. */
function halve(unit: Unit): [Unit, Unit] {
  const { text, lead, heading, start } = unit;
  const middle = Math.floor(text.length / 2);
  const nearby = text.slice(Math.floor(middle / 2), middle);
  const space = nearby.search(/\s\S*$/);

  let cut = space > 0 ? Math.floor(middle / 2) + space : middle;
  // Don't cut an emoji in two.
  if (/[\uDC00-\uDFFF]/.test(text.charAt(cut))) cut -= 1;

  const first = text.slice(0, cut).trimEnd();
  const second = text.slice(cut);
  const rest = second.trimStart();
  return [
    makeUnit(first, lead, heading, start),
    makeUnit(rest, rest === second ? "" : " ", heading, start),
  ];
}

function joinUnits(units: Unit[]): string {
  return units
    .map((unit, index) => (index === 0 ? unit.text : unit.lead + unit.text))
    .join("");
}

function sumTokens(units: Unit[]): number {
  return units.reduce((sum, unit) => sum + unit.tokens, 0);
}
