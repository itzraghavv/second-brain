import { lookup } from "node:dns";
import { isIP, type LookupFunction } from "node:net";
import { parseWebUrl } from "@sb/core";
import { Agent, fetch, type Response } from "undici";
import { PermanentError, TemporaryError } from "./errors";
import { isPublicAddress } from "./public-address";

const TIMEOUT_MS = 15_000;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 5;

const HEADERS = {
  "user-agent": "Mozilla/5.0 (compatible; SecondBrain/2.0)",
  accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1",
  "accept-language": "en,*;q=0.5",
};

export interface FetchedPage {
  /** Where the redirects ended. */
  url: string;
  /** "json" only for a data request. */
  kind: "html" | "text" | "json";
  body: string;
}

/** Asks for JSON instead of a page. */
export interface DataRequest {
  /** Sent as JSON in a POST. Without it, the request is a GET. */
  post?: unknown;
  userAgent?: string;
}

export type FetchPage = (
  url: string,
  data?: DataRequest,
) => Promise<FetchedPage>;

class BlockedAddressError extends Error {}

/**
 * Fetches pages from the public internet only. The address is checked at the moment of
 * connecting, for every redirect too, so a name can't point elsewhere after the check.
 */
export function createPageFetcher({
  isAllowed = isPublicAddress,
  timeoutMs = TIMEOUT_MS,
}: {
  /** Tests allow their own local server. */
  isAllowed?: (address: string) => boolean;
  timeoutMs?: number;
} = {}): FetchPage {
  const lookupAllowed: LookupFunction = (hostname, options, callback) => {
    lookup(hostname, { ...options, all: true }, (error, addresses) => {
      const [first] = addresses ?? [];
      if (error) return callback(error, []);
      if (!first || !addresses.every(({ address }) => isAllowed(address))) {
        return callback(new BlockedAddressError(), []);
      }
      if (options.all) callback(null, addresses);
      else callback(null, first.address, first.family);
    });
  };
  const agent = new Agent({ connect: { lookup: lookupAllowed } });

  async function send(
    url: URL,
    signal: AbortSignal,
    data?: DataRequest,
  ): Promise<Response> {
    // An address written as numbers is never looked up.
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (isIP(host) && !isAllowed(host)) throw new BlockedAddressError();
    return fetch(url, {
      dispatcher: agent,
      headers: data ? dataHeaders(data) : HEADERS,
      redirect: "manual",
      signal,
      ...(data?.post !== undefined && {
        method: "POST",
        body: JSON.stringify(data.post),
      }),
    });
  }

  return async function fetchPage(address, data) {
    const signal = AbortSignal.timeout(timeoutMs);
    let url = parseWebUrl(address);
    try {
      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        if (!url) throw new PermanentError("That isn't a web address.");
        const response = await send(url, signal, data);

        const location = response.headers.get("location");
        if (response.status >= 300 && response.status < 400 && location) {
          await response.body?.cancel();
          url = URL.canParse(location, url)
            ? parseWebUrl(new URL(location, url).href)
            : null;
          continue;
        }
        if (!response.ok) {
          await response.body?.cancel();
          throw statusError(response);
        }
        return { url: url.href, ...(await readBody(response, data)) };
      }
    } catch (error) {
      throw toKnownError(error);
    }
    throw new PermanentError("The page redirects too many times.");
  };
}

function dataHeaders({ post, userAgent }: DataRequest) {
  return {
    ...HEADERS,
    accept: "application/json",
    ...(userAgent && { "user-agent": userAgent }),
    ...(post !== undefined && { "content-type": "application/json" }),
  };
}

async function readBody(
  response: Response,
  data?: DataRequest,
): Promise<Pick<FetchedPage, "kind" | "body">> {
  const contentType = response.headers.get("content-type") ?? "text/html";
  const type = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  const kind = ["text/html", "application/xhtml+xml"].includes(type)
    ? "html"
    : ["text/plain", "text/markdown"].includes(type)
      ? "text"
      : data && type === "application/json"
        ? "json"
        : undefined;
  if (!kind) {
    await response.body?.cancel();
    throw new PermanentError(
      `Only web pages can be read so far, and this is ${type || "something else"}.`,
    );
  }

  const parts: Uint8Array[] = [];
  let size = 0;
  // Counted after decompression, so a small download can't unpack into a huge one.
  for await (const part of response.body ?? []) {
    size += part.byteLength;
    if (size > MAX_BYTES) throw new PermanentError("The page is too large.");
    parts.push(part);
  }
  return { kind, body: decode(Buffer.concat(parts), contentType) };
}

/** Uses the encoding the page names, or else UTF-8 if it fits, or else Windows-1252. */
export function decode(bytes: Uint8Array, contentType: string): string {
  const start = new TextDecoder("latin1").decode(bytes.subarray(0, 4096));
  const named =
    /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ??
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(start)?.[1];
  if (named) {
    try {
      return new TextDecoder(named).decode(bytes);
    } catch {
      // Not an encoding we know.
    }
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function statusError(response: Response): Error {
  const { status } = response;
  if (status === 404 || status === 410) {
    return new PermanentError(`The page no longer exists (${status}).`);
  }
  if ([408, 425, 429].includes(status) || status >= 500) {
    return new TemporaryError(`The site had a problem (${status}).`, {
      retryAfterMs: retryAfterMs(response.headers.get("retry-after")),
    });
  }
  return new PermanentError(`The site refused to show the page (${status}).`);
}

/** `Retry-After` is a number of seconds or a date. */
function retryAfterMs(value: string | null): number | undefined {
  if (!value) return undefined;
  const ms = /^\d+$/.test(value)
    ? Number(value) * 1000
    : Date.parse(value) - Date.now();
  return ms >= 0 ? ms : undefined;
}

/** fetch reports every network problem as "fetch failed", with the reason inside. */
function toKnownError(error: unknown): Error {
  if (error instanceof PermanentError || error instanceof TemporaryError) {
    return error;
  }
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    const code = "code" in cause ? String(cause.code) : "";
    if (cause instanceof BlockedAddressError) {
      return new PermanentError("That address isn't on the public internet.");
    }
    if (code === "ENOTFOUND") {
      return new PermanentError("The site no longer exists.");
    }
    if (/CERT|UNABLE_TO_VERIFY/.test(code)) {
      return new PermanentError("The site's security certificate isn't valid.");
    }
    if (cause.name === "TimeoutError") {
      return new TemporaryError("The site took too long to answer.");
    }
  }
  return new TemporaryError("The site could not be reached.", { cause: error });
}
