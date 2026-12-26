import { Readability } from "@mozilla/readability";
import { articleText, MAX_LENGTH } from "@sb/shared";
import { parseHTML } from "linkedom";
import { PermanentError } from "./errors";
import type { FetchedPage } from "./fetch-page";

/** Pages with more elements than this get their plain text, not a search for the article. */
const MAX_ELEMENTS = 50_000;

/** An article shorter than this may be a page that needs JavaScript to show anything. */
const SHORT_TEXT = 200;

export interface PageContent {
  title: string | null;
  author: string | null;
  site: string | null;
  /** Paragraphs separated by a blank line, headings marked with "#". */
  text: string;
  /** The page's own idea of its address, from `rel=canonical`. */
  declaredUrl: string | null;
}

/** Finds the article in a page, and what the page says about itself. */
export function readPage(page: FetchedPage): PageContent {
  if (page.kind === "text") {
    return {
      title: null,
      author: null,
      site: null,
      text: requireText(cleanText(page.body)),
      declaredUrl: null,
    };
  }

  const document = parse(page.body);
  const meta = (name: string) =>
    cleanLine(
      document
        .querySelector(`meta[property="${name}"], meta[name="${name}"]`)
        ?.getAttribute("content"),
    );
  const description = meta("og:description") ?? meta("description");
  const canonical = document
    .querySelector('link[rel="canonical"]')
    ?.getAttribute("href");
  const pageTitle =
    meta("og:title") ?? cleanLine(document.querySelector("title")?.textContent);

  // Reading the article takes the document apart, so it comes last.
  const article = readArticle(document);
  // Pages that aren't articles still have text.
  let text = article?.text || cleanText(articleText(parse(page.body).body));
  if (description && text.length < SHORT_TEXT && !text.includes(description)) {
    text = text ? `${description}\n\n${text}` : description;
  }

  return {
    title: pageTitle ?? cleanLine(article?.title),
    author: cleanLine(article?.byline),
    site: meta("og:site_name"),
    text: requireText(text),
    declaredUrl:
      canonical && URL.canParse(canonical, page.url)
        ? new URL(canonical, page.url).href
        : null,
  };
}

function parse(html: string): Document {
  // Browsers add these tags when they are missing. This parser doesn't.
  const whole = /<html[\s>]/i.test(html)
    ? html
    : `<!doctype html><html><head></head><body>${html}</body></html>`;
  return parseHTML(whole).document;
}

function readArticle(document: Document) {
  try {
    const article = new Readability<Node>(document, {
      serializer: (node) => node,
      maxElemsToParse: MAX_ELEMENTS,
    }).parse();
    return (
      article?.content && {
        title: article.title,
        byline: article.byline,
        text: cleanText(articleText(article.content)),
      }
    );
  } catch {
    return null;
  }
}

function requireText(text: string): string {
  if (!text) throw new PermanentError("There was no text to read on the page.");
  return text;
}

/** Drops what Postgres refuses to store, and the end of very long texts. */
export function cleanText(text: string): string {
  return text
    .replaceAll("\0", "")
    .slice(0, MAX_LENGTH.capturedText)
    .toWellFormed()
    .trim();
}

export function cleanLine(text: string | null | undefined): string | null {
  const line = cleanText((text ?? "").replace(/\s+/g, " "));
  return line.slice(0, MAX_LENGTH.title).toWellFormed().trim() || null;
}
