// Turns an article's HTML into plain text that the chunker can split: paragraphs are
// separated by a blank line, and headings keep their level as "#", "##" or "###".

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

export function articleText(root: Node): string {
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

  function visitChildren(node: Node) {
    for (const child of node.childNodes) visit(child);
  }

  function visit(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      line += (node.textContent ?? "").replace(/\s+/g, " ");
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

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
