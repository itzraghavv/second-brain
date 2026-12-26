import { Readability } from "@mozilla/readability";
import { articleText } from "@sb/shared";

/** What the capture script reads from a page. */
export interface Capture {
  title: string;
  text: string;
  selection: string;
  author?: string;
}

/** Reads the title, the article text and the selected text. Doesn't change the page. */
export function capture(page: Document): Capture {
  const article = readArticle(page);
  return {
    title: pickTitle(page.title, article?.title),
    // Pages that aren't articles, such as a dashboard, still have visible text.
    text: article?.text || page.body?.innerText || "",
    selection: page.getSelection()?.toString() ?? "",
  };
}

function readArticle(page: Document) {
  try {
    // Readability takes the document apart, so it gets a copy.
    const copy = page.cloneNode(true) as Document;
    const article = new Readability<Node>(copy, {
      serializer: (node) => node,
    }).parse();
    return (
      article?.content && {
        title: article.title,
        text: articleText(article.content),
      }
    );
  } catch (error) {
    console.warn("Second Brain couldn't read the article on this page.", error);
    return null;
  }
}

/**
 * The article's own title is cleaner than the tab's ("Title" against "Title | Site"). But
 * sites that change pages without reloading can leave the previous page's title in their
 * metadata, so it only counts if the tab's title contains it.
 */
function pickTitle(tabTitle: string, articleTitle?: string | null): string {
  const title = articleTitle?.trim();
  return title && tabTitle.includes(title) ? title : tabTitle.trim();
}
