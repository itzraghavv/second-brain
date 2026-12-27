// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { parseBookmarkFile } from "./bookmark-file";

// What Chrome writes, including its unclosed tags.
const CHROME = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<!-- This is an automatically generated file.
     It will be read and overwritten.
     DO NOT EDIT! -->
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
    <DT><H3 ADD_DATE="1600000000" LAST_MODIFIED="1600000001" PERSONAL_TOOLBAR_FOLDER="true">Bookmarks bar</H3>
    <DL><p>
        <DT><A HREF="https://example.com/?a=1&amp;b=2" ADD_DATE="1600000000" ICON="data:image/png;base64,AAAA">Tom &amp; Jerry &lt;3</A>
        <DT><H3 ADD_DATE="1600000000" LAST_MODIFIED="0">Databases</H3>
        <DL><p>
            <DT><A HREF="https://postgresql.org/" ADD_DATE="1600000000">Postgres</A>
            <DT><H3 ADD_DATE="1600000000" LAST_MODIFIED="0">Pooling, etc.</H3>
            <DL><p>
                <DT><A HREF="https://pgbouncer.org/" ADD_DATE="1600000000">PgBouncer</A>
            </DL><p>
            <DT><H3 ADD_DATE="1600000000" LAST_MODIFIED="0">Empty</H3>
            <DL><p>
            </DL><p>
            <DT><A HREF="https://sqlite.org/" ADD_DATE="1600000000">SQLite</A>
        </DL><p>
    </DL><p>
    <DT><A HREF="javascript:alert(1)" ADD_DATE="1600000000">Bookmarklet</A>
</DL><p>
`;

describe("parseBookmarkFile", () => {
  it("reads a Chrome export", () => {
    const savedAt = "2020-09-13T12:26:40.000Z";
    expect(parseBookmarkFile(CHROME)).toEqual([
      {
        url: "https://example.com/?a=1&b=2",
        title: "Tom & Jerry <3",
        tags: [],
        savedAt,
      },
      {
        url: "https://postgresql.org/",
        title: "Postgres",
        tags: ["Databases"],
        savedAt,
      },
      {
        url: "https://pgbouncer.org/",
        title: "PgBouncer",
        tags: ["Databases", "Pooling, etc."],
        savedAt,
      },
      {
        url: "https://sqlite.org/",
        title: "SQLite",
        tags: ["Databases"],
        savedAt,
      },
      {
        url: "javascript:alert(1)",
        title: "Bookmarklet",
        tags: [],
        savedAt,
      },
    ]);
  });

  it("reads Firefox tags, and descriptions between a folder and its list", () => {
    const file = `<H1>Bookmarks Menu</H1>
      <DL><p>
        <DT><H3>Reading</H3>
        <DD>Things to read
        <DL><p>
          <DT><A HREF="https://a.example/" TAGS="long,essay">A</A>
          <DD>A description
          <DT><A HREF="https://b.example/">B</A>
        </DL><p>
      </DL>`;
    expect(parseBookmarkFile(file)).toMatchObject([
      { title: "A", tags: ["Reading", "long", "essay"], savedAt: undefined },
      { title: "B", tags: ["Reading"], savedAt: undefined },
    ]);
  });

  it("finds nothing in a file that isn't a bookmark export", () => {
    const page = `<p><a href="https://example.com">A web page</a></p>`;
    expect(parseBookmarkFile(page)).toEqual([]);
    expect(parseBookmarkFile("")).toEqual([]);
  });
});
