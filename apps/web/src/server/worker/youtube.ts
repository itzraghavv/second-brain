import type { TranscriptLine } from "@sb/core";
import { z } from "zod";
import { PermanentError, TemporaryError } from "./errors";
import type { FetchedPage, FetchPage } from "./fetch-page";
import { cleanLine, cleanText } from "./read-page";

// YouTube has no official way to read the transcript of someone else's video. This uses the
// request that YouTube's own apps make, which can change or be refused at any time, above all
// for servers. Then the title and description, which are easier to get, have to do.

const PLAYER_URL =
  "https://www.youtube.com/youtubei/v1/player?prettyPrint=false";
/** The transcript addresses that the website gets only work inside its player. */
const APP = { clientName: "ANDROID", clientVersion: "20.10.38" };
const APP_USER_AGENT = `com.google.android.youtube/${APP.clientVersion} (Linux; U; Android 14)`;

export interface Video {
  title: string;
  /** The channel. */
  author: string | null;
  /** Empty if there is none. */
  description: string;
  /** Empty if the video has none, or if there was a problem. */
  transcript: TranscriptLine[];
  /** Why the video may have a transcript that isn't here. */
  problem?: Error;
}

/** Throws a PermanentError or TemporaryError if not even the title can be read. */
export async function readVideo(
  videoId: string,
  fetchPage: FetchPage,
): Promise<Video> {
  let problem: Error;
  try {
    const { details, tracks } = await askPlayer(videoId, fetchPage);
    const video = {
      title: details.title,
      author: cleanLine(details.author),
      description: cleanText(details.shortDescription),
    };
    try {
      const track = pickTrack(tracks);
      const transcript = track ? await readTrack(track, fetchPage) : [];
      return { ...video, transcript };
    } catch (error) {
      return { ...video, transcript: [], problem: asError(error) };
    }
  } catch (error) {
    problem = asError(error);
  }
  return {
    ...(await readPublicDetails(videoId, fetchPage)),
    transcript: [],
    problem,
  };
}

const trackSchema = z.object({
  baseUrl: z.string(),
  languageCode: z.string(),
  /** "asr" for speech recognition. Not set if a person wrote it. */
  kind: z.string().optional(),
});
export type Track = z.infer<typeof trackSchema>;

const playerSchema = z.object({
  playabilityStatus: z.object({ status: z.string() }),
  videoDetails: z.object({
    videoId: z.string(),
    title: z.string().transform(cleanLine).pipe(z.string()),
    author: z.string().optional(),
    shortDescription: z.string().default(""),
  }),
  captions: z
    .object({
      playerCaptionsTracklistRenderer: z
        .object({ captionTracks: z.array(trackSchema).default([]) })
        .optional(),
    })
    .optional(),
});

async function askPlayer(videoId: string, fetchPage: FetchPage) {
  const response = await fetchPage(PLAYER_URL, {
    post: { context: { client: APP }, videoId },
    userAgent: APP_USER_AGENT,
  });
  const player = playerSchema.parse(JSON.parse(response.body));
  // Clients that YouTube doesn't trust can get another video in place of this one.
  if (player.videoDetails.videoId !== videoId) {
    throw new Error("YouTube answered with another video.");
  }
  const tracks =
    player.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  const { status } = player.playabilityStatus;
  // A stream that hasn't started has no transcript yet, which is no problem.
  if (
    tracks.length === 0 &&
    status !== "OK" &&
    status !== "LIVE_STREAM_OFFLINE"
  ) {
    throw new Error(`YouTube refused to play the video (${status}).`);
  }
  return { details: player.videoDetails, tracks };
}

/** The language that is spoken, if possible, and people's captions before automatic ones. */
export function pickTrack(tracks: Track[]): Track | undefined {
  const language = (track: Track) => track.languageCode.split("-")[0];
  const automatic = tracks.find((track) => track.kind === "asr");
  const written = tracks.filter((track) => track.kind !== "asr");
  if (automatic) {
    const spoken = language(automatic);
    return written.find((track) => language(track) === spoken) ?? automatic;
  }
  return written.find((track) => language(track) === "en") ?? written[0];
}

const captionsSchema = z.object({
  events: z.array(
    z.object({
      tStartMs: z.number().default(0),
      segs: z.array(z.object({ utf8: z.string().default("") })).default([]),
    }),
  ),
});

async function readTrack(
  track: Track,
  fetchPage: FetchPage,
): Promise<TranscriptLine[]> {
  const url = new URL(track.baseUrl, PLAYER_URL);
  if (url.origin !== new URL(PLAYER_URL).origin) {
    throw new Error("The transcript isn't on YouTube.");
  }
  url.searchParams.set("fmt", "json3");
  const { body } = await fetchPage(url.href, { userAgent: APP_USER_AGENT });
  // When YouTube refuses, the answer is empty instead of an error.
  const { events } = captionsSchema.parse(JSON.parse(body));

  const lines: TranscriptLine[] = [];
  for (const { tStartMs, segs } of events) {
    const text = cleanText(
      segs
        .map((seg) => seg.utf8)
        .join("")
        .replace(/\s+/g, " "),
    );
    // Sounds, such as "[Music]", say nothing about the video.
    if (!text || /^\[[^\]]*\]$/.test(text)) continue;
    lines.push({ text, start: tStartMs / 1000 });
  }
  return lines;
}

const embedSchema = z.object({
  title: z.string().transform(cleanLine).pipe(z.string()),
  author_name: z.string().optional(),
});

/** What YouTube tells everyone: the official embed data, and the video's page. */
async function readPublicDetails(
  videoId: string,
  fetchPage: FetchPage,
): Promise<Omit<Video, "transcript">> {
  const address = `https://www.youtube.com/watch?v=${videoId}`;
  const errors: Error[] = [];

  const embed = await fetchPage(
    `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(address)}`,
    {},
  )
    .then(({ body }) => embedSchema.parse(JSON.parse(body)))
    .catch((error: unknown) => void errors.push(asError(error)));

  const page = await fetchPage(address)
    .then(readWatchPage)
    .catch((error: unknown) => void errors.push(asError(error)));

  const title = embed?.title ?? page?.title;
  if (!title) {
    throw (
      errors.find((error) => error instanceof TemporaryError) ??
      new PermanentError("The video is private or no longer exists.")
    );
  }
  return {
    title,
    author: cleanLine(embed?.author_name),
    description: page?.description ?? "",
  };
}

/** The page's visible description is cut off, but the player's data in it has all of it. */
function readWatchPage({ body }: FetchedPage) {
  const find = (before: string) => {
    const json = new RegExp(`${before}("(?:[^"\\\\]|\\\\.)*")`).exec(body)?.[1];
    return json === undefined ? null : z.string().parse(JSON.parse(json));
  };
  return {
    title: cleanLine(find('"videoDetails":\\{"videoId":"[\\w-]+","title":')),
    description: cleanText(
      find('"shortDescription":') ??
        // Below the video, which is there even if the player asks for a login.
        find('"attributedDescription":\\{"content":') ??
        "",
    ),
  };
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}
