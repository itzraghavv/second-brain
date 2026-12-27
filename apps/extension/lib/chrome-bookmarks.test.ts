import { expect, it } from "vitest";
import { flattenBookmarks } from "./chrome-bookmarks";

it("flattens the tree and turns folders into tags", () => {
  const dateAdded = 1_600_000_000_000;
  const savedAt = "2020-09-13T12:26:40.000Z";
  const tree = [
    {
      title: "",
      children: [
        {
          title: "Bookmarks bar",
          children: [
            { title: "Example", url: "https://example.com/", dateAdded },
            {
              title: "Databases",
              children: [
                {
                  title: "Pooling",
                  children: [
                    {
                      title: "PgBouncer",
                      url: "https://pgbouncer.org/",
                      dateAdded,
                    },
                  ],
                },
                { title: "Empty", children: [] },
                { title: "Postgres", url: "https://postgresql.org/" },
              ],
            },
          ],
        },
        { title: "Other bookmarks", children: [] },
      ],
    },
  ];

  expect(flattenBookmarks(tree)).toEqual([
    { url: "https://example.com/", title: "Example", tags: [], savedAt },
    {
      url: "https://pgbouncer.org/",
      title: "PgBouncer",
      tags: ["Databases", "Pooling"],
      savedAt,
    },
    {
      url: "https://postgresql.org/",
      title: "Postgres",
      tags: ["Databases"],
      savedAt: undefined,
    },
  ]);
});
