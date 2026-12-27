import { spawn } from "node:child_process";
import { createInterface, emitKeypressEvents, type Key } from "node:readline";
import { parseWebUrl } from "@sb/core";
import { Stop } from "./stop";

/** Asks for a line. Null for Ctrl+C or the end of the input. */
export type Ask = (prompt: string) => Promise<string | null>;

/** Waits for a key, in lower case. Null for Ctrl+C. */
export type ReadKey = () => Promise<string | null>;

export async function withLines(use: (ask: Ask) => Promise<void>) {
  requireTerminal();
  const lines = inbox<string | null>();
  const reader = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  reader.on("line", lines.add);
  reader.on("close", () => lines.add(null));
  try {
    await use((prompt) => {
      reader.setPrompt(prompt);
      reader.prompt();
      return lines.next();
    });
  } finally {
    reader.close();
  }
}

export async function withKeys(use: (readKey: ReadKey) => Promise<void>) {
  requireTerminal();
  const { stdin } = process;
  const keys = inbox<string | null>();
  const onKey = (text: string | undefined, key: Key) =>
    keys.add(
      key.ctrl && key.name === "c"
        ? null
        : (text ?? key.name ?? "").toLowerCase(),
    );
  emitKeypressEvents(stdin);
  stdin.setRawMode(true);
  stdin.on("keypress", onKey);
  stdin.resume();
  try {
    await use(keys.next);
  } finally {
    stdin.off("keypress", onKey);
    stdin.setRawMode(false);
    stdin.pause();
  }
}

function requireTerminal() {
  if (!process.stdin.isTTY) throw new Stop("Run this in a terminal.");
}

/** Keeps what was typed before the tool asked for it. */
function inbox<T>() {
  const waiting: T[] = [];
  let deliver: ((value: T) => void) | undefined;
  return {
    add(value: T) {
      if (deliver) deliver(value);
      else waiting.push(value);
      deliver = undefined;
    },
    async next(): Promise<T> {
      if (waiting.length > 0) return waiting.shift()!;
      return new Promise<T>((resolve) => (deliver = resolve));
    },
  };
}

/** Opens an address without a shell, where `&` and quotes would mean something else. */
export function openInBrowser(input: string) {
  const url = parseWebUrl(input)?.href;
  if (!url) return;
  const [command, args] =
    process.platform === "win32"
      ? (["rundll32", ["url.dll,FileProtocolHandler", url]] as const)
      : process.platform === "darwin"
        ? (["open", [url]] as const)
        : (["xdg-open", [url]] as const);
  spawn(command, args, { stdio: "ignore", detached: true })
    .on("error", () => console.log(`Couldn't open a browser: ${url}`))
    .unref();
}

/** Text from a web page, on one line and without codes that would control the terminal. */
export function plain(text: string, maxLength = 400): string {
  const line = text.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
  if (line.length <= maxLength) return line;
  return `${line.slice(0, maxLength).toWellFormed()}…`;
}
