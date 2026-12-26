import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PermanentError, TemporaryError } from "./errors";
import { createPageFetcher, type DataRequest, decode } from "./fetch-page";

const routes: Record<string, RequestListener> = {
  "/page": (_, response) => {
    response.setHeader("content-type", "text/html; charset=utf-8");
    response.end("<p>Héllo</p>");
  },
  "/text": (_, response) => {
    response.setHeader("content-type", "text/plain");
    response.end("plain");
  },
  "/moved": (_, response) => {
    response.writeHead(301, { location: "/page" }).end();
  },
  "/loop": (_, response) => {
    response.writeHead(302, { location: "/loop" }).end();
  },
  "/to-private": (_, response) => {
    response.writeHead(302, { location: "http://169.254.169.254/" }).end();
  },
  "/to-file": (_, response) => {
    response.writeHead(302, { location: "file:///etc/passwd" }).end();
  },
  "/data": async (request, response) => {
    let body = "";
    for await (const part of request) body += part;
    response.setHeader("content-type", "application/json; charset=UTF-8");
    response.end(
      JSON.stringify([
        request.method,
        request.headers["user-agent"],
        request.headers["content-type"],
        body,
      ]),
    );
  },
  "/pdf": (_, response) => {
    response.setHeader("content-type", "application/pdf");
    response.end("%PDF");
  },
  "/bomb": (_, response) => {
    response.setHeader("content-type", "text/html");
    response.setHeader("content-encoding", "gzip");
    response.end(gzipSync(Buffer.alloc(6 * 1024 * 1024, "a")));
  },
  "/busy": (_, response) => {
    response.writeHead(429, { "retry-after": "120" }).end();
  },
  "/broken": (_, response) => {
    response.writeHead(503).end();
  },
  "/forbidden": (_, response) => {
    response.writeHead(403).end();
  },
  "/slow": () => {
    // Never answers.
  },
};

let server: Server;
let base: string;

beforeAll(async () => {
  server = createServer((request, response) => {
    const route = routes[request.url ?? ""];
    if (route) route(request, response);
    else response.writeHead(404).end();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

const fetchLocal = createPageFetcher({
  isAllowed: (address) => address === "127.0.0.1",
  timeoutMs: 1000,
});

describe("fetching a page", () => {
  it("returns its text", async () => {
    expect(await fetchLocal(`${base}/page`)).toEqual({
      url: `${base}/page`,
      kind: "html",
      body: "<p>Héllo</p>",
    });
    expect(await fetchLocal(`${base}/text`)).toMatchObject({ kind: "text" });
  });

  it("returns data only if asked for it", async () => {
    const ask = async (data: DataRequest) =>
      JSON.parse((await fetchLocal(`${base}/data`, data)).body);
    expect(await ask({ post: { a: 1 }, userAgent: "app" })).toEqual([
      "POST",
      "app",
      "application/json",
      '{"a":1}',
    ]);
    expect(await ask({})).toEqual([
      "GET",
      expect.stringContaining("SecondBrain"),
      null,
      "",
    ]);
    await expect(fetchLocal(`${base}/data`)).rejects.toThrow(
      "application/json",
    );
  });

  it("follows redirects and says where they ended", async () => {
    const page = await fetchLocal(`${base}/moved`);
    expect(page.url).toBe(`${base}/page`);
  });

  it.each([
    ["/missing", "no longer exists (404)"],
    ["/forbidden", "refused"],
    ["/loop", "too many times"],
    ["/pdf", "application/pdf"],
    ["/bomb", "too large"],
    ["/to-private", "public internet"],
    ["/to-file", "web address"],
  ])("gives up on %s", async (path, message) => {
    const result = fetchLocal(base + path);
    await expect(result).rejects.toBeInstanceOf(PermanentError);
    await expect(result).rejects.toThrow(message);
  });

  it.each([
    ["/busy", 120_000],
    ["/broken", undefined],
    ["/slow", undefined],
  ])("can try %s again later", async (path, retryAfterMs) => {
    const error = await fetchLocal(base + path).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TemporaryError);
    expect(error).toMatchObject({ retryAfterMs });
  });
});

describe("private addresses", () => {
  const fetchPage = createPageFetcher();

  it("are refused, however they are written", async () => {
    const { port } = new URL(base);
    for (const host of [
      "127.0.0.1",
      "localhost", // a name that points to one
      "2130706433",
      "0x7f.1",
      "[::1]",
      "[::ffff:127.0.0.1]",
    ]) {
      await expect(fetchPage(`http://${host}:${port}/page`)).rejects.toThrow(
        "public internet",
      );
    }
  });
});

describe("decode", () => {
  const cafe = Buffer.from("caf\xe9", "latin1");
  it("uses the encoding from the header or the page", () => {
    expect(decode(cafe, "text/html; charset=ISO-8859-1")).toBe("café");
    const page = Buffer.concat([Buffer.from('<meta charset="latin1">'), cafe]);
    expect(decode(page, "text/html")).toContain("café");
  });

  it("guesses when there is none, or an unknown one", () => {
    expect(decode(Buffer.from("café"), "text/html")).toBe("café");
    expect(decode(cafe, "text/html; charset=nonsense")).toBe("café");
  });
});
