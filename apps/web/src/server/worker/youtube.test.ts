import { expect, it } from "vitest";
import { PermanentError, TemporaryError } from "./errors";
import type { FetchPage } from "./fetch-page";
import { pickTrack, readVideo, type Track } from "./youtube";

// Written by hand after what YouTube sends, with only the parts that are used.

const ID = "dQw4w9WgXcQ";
const CAPTIONS = "https://www.youtube.com/api/timedtext?v=dQw4w9WgXcQ&lang=en";

const player = (changes: object = {}) => ({
  playabilityStatus: { status: "OK" },
  videoDetails: {
    videoId: ID,
    title: "Pooling explained",
    author: "Ada",
    shortDescription: "How pools work.\n\nLinks below.",
  },
  captions: {
    playerCaptionsTracklistRenderer: {
      captionTracks: [{ baseUrl: CAPTIONS, languageCode: "en", kind: "asr" }],
    },
  },
  ...changes,
});
const captions = {
  events: [
    { tStartMs: 0, id: 1 }, // sets up the window, without text
    { tStartMs: 0, segs: [{ utf8: "[Music]" }] },
    { tStartMs: 1360, segs: [{ utf8: "so" }, { utf8: " a pool" }] },
    { tStartMs: 3000, aAppend: 1, segs: [{ utf8: "\n" }] },
    { tStartMs: 61_000, segs: [{ utf8: "keeps\nconnections" }] },
  ],
};
const embed = { title: "Pooling explained", author_name: "Ada" };
const watchPage = (title: string, description: string) =>
  `<html><body><script>var ytInitialPlayerResponse = {"videoDetails":{"videoId":"${ID}",` +
  `"title":"${title}","shortDescription":"${description}","isPrivate":false}};</script>`;

/** Answers each kind of request with a text, an object as JSON, or an error. */
function youTube(answers: {
  player?: unknown;
  captions?: unknown;
  embed?: unknown;
  watch?: unknown;
}) {
  const requests: string[] = [];
  const fetchPage: FetchPage = async (address) => {
    const { pathname, searchParams } = new URL(address);
    const kind = {
      "/youtubei/v1/player": "player",
      "/api/timedtext": "captions",
      "/oembed": "embed",
      "/watch": "watch",
    }[pathname] as keyof typeof answers;
    requests.push(kind);
    if (kind === "captions") expect(searchParams.get("fmt")).toBe("json3");
    const answer = answers[kind] ?? new PermanentError("Refused.");
    if (answer instanceof Error) throw answer;
    return {
      url: address,
      kind: kind === "watch" ? "html" : "json",
      body: typeof answer === "string" ? answer : JSON.stringify(answer),
    };
  };
  return { fetchPage, requests };
}

const read = (answers: Parameters<typeof youTube>[0]) =>
  readVideo(ID, youTube(answers).fetchPage);

it("reads the title, channel, description and transcript", async () => {
  const { fetchPage, requests } = youTube({ player: player(), captions });
  expect(await readVideo(ID, fetchPage)).toEqual({
    title: "Pooling explained",
    author: "Ada",
    description: "How pools work.\n\nLinks below.",
    transcript: [
      { text: "so a pool", start: 1.36 },
      { text: "keeps connections", start: 61 },
    ],
  });
  expect(requests).toEqual(["player", "captions"]);
});

it("sees no problem in a video without captions", async () => {
  const video = await read({ player: player({ captions: undefined }) });
  expect(video).toMatchObject({ title: "Pooling explained", transcript: [] });
  expect(video.problem).toBeUndefined();
});

it.each([
  ["an empty answer", ""],
  ["a rate limit", new TemporaryError("Busy.")],
  ["another format", { wrong: true }],
])("keeps the description if the captions are %s", async (_, answer) => {
  const video = await read({ player: player(), captions: answer });
  expect(video).toMatchObject({ author: "Ada", transcript: [] });
  expect(video.description).toContain("How pools work.");
  expect(video.problem).toBeInstanceOf(Error);
});

it("only fetches captions from YouTube", async () => {
  const elsewhere = player({
    captions: {
      playerCaptionsTracklistRenderer: {
        captionTracks: [{ baseUrl: "https://evil.example/", languageCode: "" }],
      },
    },
  });
  const { fetchPage, requests } = youTube({ player: elsewhere, captions });
  expect((await readVideo(ID, fetchPage)).problem).toBeInstanceOf(Error);
  expect(requests).toEqual(["player"]);
});

it.each([
  ["refuses", new PermanentError("Refused.")],
  ["wants a login", { playabilityStatus: { status: "LOGIN_REQUIRED" } }],
  [
    "sends another video",
    player({
      videoDetails: { videoId: "aQvGIIdgFDM", title: "Not available" },
    }),
  ],
])("uses the public details if the player %s", async (_, answer) => {
  const watch = watchPage(
    "Pooling explained",
    String.raw`Say \"pool\".\nLinks \u0026 more.`,
  );
  const video = await read({ player: answer, embed, watch });
  expect(video).toMatchObject({
    title: "Pooling explained",
    author: "Ada",
    description: 'Say "pool".\nLinks & more.',
    transcript: [],
  });
  expect(video.problem).toBeInstanceOf(Error);
});

it("gets by with either of the public details", async () => {
  expect(await read({ embed })).toMatchObject({
    title: "Pooling explained",
    description: "",
  });
  const watch = watchPage("Pooling explained", "Hi");
  expect(await read({ watch })).toMatchObject({
    title: "Pooling explained",
    author: null,
    description: "Hi",
  });
});

it("finds the description on a page whose player asks for a login", async () => {
  const watch =
    '<title> - YouTube</title><script>var x = {"playabilityStatus":{"status":"LOGIN_REQUIRED"},' +
    '"attributedDescription":{"content":"How pools\\nwork.","commandRuns":[]}};</script>';
  expect(await read({ embed, watch })).toMatchObject({
    title: "Pooling explained",
    description: "How pools\nwork.",
  });
});

it("gives up on a video that is gone, but not when YouTube is busy", async () => {
  await expect(read({ watch: "<title>- YouTube</title>" })).rejects.toThrow(
    new PermanentError("The video is private or no longer exists."),
  );
  await expect(read({ embed: new TemporaryError("Busy.") })).rejects.toThrow(
    TemporaryError,
  );
});

it("picks the spoken language, and people's captions over automatic ones", () => {
  const track = (languageCode: string, kind?: string): Track => ({
    baseUrl: CAPTIONS,
    languageCode,
    kind,
  });
  const hindi = track("hi", "asr");
  expect(pickTrack([track("es"), hindi])).toBe(hindi);
  expect(pickTrack([hindi, track("hi-IN")])?.languageCode).toBe("hi-IN");
  expect(pickTrack([track("es"), track("en-GB")])?.languageCode).toBe("en-GB");
  expect(pickTrack([track("es"), track("fr")])?.languageCode).toBe("es");
  expect(pickTrack([])).toBeUndefined();
});
