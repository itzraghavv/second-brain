// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { articleText } from "./article-text";

function textOf(html: string) {
  const root = document.createElement("div");
  root.innerHTML = html;
  return articleText(root);
}

describe("articleText", () => {
  it("separates paragraphs and keeps heading levels", () => {
    expect(
      textOf("<h1>Pooling</h1><p>One <b>two</b>\n three.</p><h3>Why</h3>Four"),
    ).toBe("# Pooling\n\nOne two three.\n\n### Why\n\nFour");
  });

  it("marks list items, and keeps table rows on one line", () => {
    expect(
      textOf(
        "<ul><li>a</li><li><p>b</p></li></ul><table><tr><th>k</th><td>v</td></tr></table>",
      ),
    ).toBe("- a\n\n- b\n\nk v");
  });

  it("keeps the layout of code", () => {
    expect(textOf("<pre><code>if x:\n    y()\n</code></pre>")).toBe(
      "if x:\n    y()",
    );
  });

  it("turns <br> into a line break and leaves out scripts", () => {
    expect(textOf("<p>a<br> b</p><script>c()</script>")).toBe("a\nb");
  });
});
