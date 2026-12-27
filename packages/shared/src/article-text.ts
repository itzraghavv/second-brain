// Turns an article's HTML into plain text that the chunker can split: paragraphs are
// separated by a blank line, and headings keep their level as "#", "##" or "###".
// The extension uses it on the page in the browser, and the worker on a page it fetched.

/** The part of the DOM's Node that is needed here. This package has no DOM types. */
export interface ArticleNode {
  readonly nodeType: number;
  readonly nodeName: string;
  readonly textContent: string | null;
  readonly childNodes: Iterable<ArticleNode>;
}

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

const SKIP = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "TEMPLATE",
  "SVG",
  "BUTTON",
  "INPUT",
  "SELECT",
  "TEXTAREA",
  "TITLE",
]);

const BLOCKS = new Set([
  "ADDRESS",
  "ARTICLE",
  "ASIDE",
  "BLOCKQUOTE",
  "DD",
  "DETAILS",
  "DIV",
  "DL",
  "DT",
  "FIGCAPTION",
  "FIGURE",
  "FOOTER",
  "FORM",
  "HEADER",
  "HR",
  "MAIN",
  "NAV",
  "OL",
  "P",
  "SECTION",
  "SUMMARY",
  "TABLE",
  "TR",
  "UL",
]);

export function articleText(root: ArticleNode): string {
  const paragraphs: string[] = [];
  let line = "";
  let bullet = "";

  function endParagraph(prefix = bullet) {
    const text = line
      .replace(/[^\S\n]+/g, " ")
      .replace(/ ?\n ?/g, "\n")
      .trim();
    if (text) {
      paragraphs.push(prefix + text);
      bullet = "";
    }
    line = "";
  }

  function visitChildren(node: ArticleNode) {
    for (const child of node.childNodes) visit(child);
  }

  function visit(node: ArticleNode) {
    if (node.nodeType === TEXT_NODE) {
      line += (node.textContent ?? "").replace(/\s+/g, " ");
      return;
    }
    if (node.nodeType !== ELEMENT_NODE) return;

    const tag = node.nodeName.toUpperCase();
    if (SKIP.has(tag)) return;

    if (tag === "BR") {
      line += "\n";
    } else if (tag === "PRE") {
      endParagraph();
      // Code keeps its line breaks and indentation.
      const code = (node.textContent ?? "").replace(/^\n+|\s+$/g, "");
      if (code) paragraphs.push(code);
    } else if (/^H[1-6]$/.test(tag)) {
      endParagraph();
      visitChildren(node);
      line = line.replaceAll("\n", " ");
      const level = Number(tag[1]);
      endParagraph(level <= 3 ? `${"#".repeat(level)} ` : "");
    } else if (tag === "LI") {
      endParagraph();
      bullet = "- ";
      visitChildren(node);
      endParagraph();
      bullet = "";
    } else if (tag === "TD" || tag === "TH") {
      visitChildren(node);
      line += " ";
    } else if (BLOCKS.has(tag)) {
      endParagraph();
      visitChildren(node);
      endParagraph();
    } else {
      visitChildren(node);
    }
  }

  visit(root);
  endParagraph();
  return paragraphs.join("\n\n");
}
