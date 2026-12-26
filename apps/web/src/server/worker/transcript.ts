import type { TranscriptLine } from "@sb/core";
import { MAX_LENGTH } from "@sb/shared";

// An item has one column for its text. A video's transcript is kept there too, below the
// description, one line per caption with its time in seconds: "[75] and then we".

const HEADING = "# Transcript";
const LINE = /^\[(\d+(?:\.\d+)?)\] (.+)$/;

export function joinTranscript(
  text: string,
  transcript: TranscriptLine[],
): string {
  if (transcript.length === 0) return text;
  let joined = text ? `${text}\n\n${HEADING}\n` : `${HEADING}\n`;
  for (const { start, text } of transcript) {
    const line = `\n[${start}] ${text}`;
    if (joined.length + line.length > MAX_LENGTH.capturedText) break;
    joined += line;
  }
  return joined;
}

/** Takes apart what `joinTranscript` made. Any other text comes back as it is. */
export function splitTranscript(stored: string): {
  text: string;
  transcript: TranscriptLine[];
} {
  // The last one, because the description could have such a heading as well.
  const at = `\n${stored}`.lastIndexOf(`\n${HEADING}\n\n`);
  if (at === -1) return { text: stored, transcript: [] };

  const transcript: TranscriptLine[] = [];
  for (const line of stored.slice(at + HEADING.length + 2).split("\n")) {
    const [, start, text] = LINE.exec(line) ?? [];
    if (!start || !text) return { text: stored, transcript: [] };
    transcript.push({ start: Number(start), text });
  }
  return { text: stored.slice(0, at).trimEnd(), transcript };
}
