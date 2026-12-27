import { bookmarkDate, type Bookmark } from "@sb/shared";

/** The parts we read of a `chrome.bookmarks` node. A node without a URL is a folder. */
export interface BookmarkNode {
  title: string;
  url?: string;
  dateAdded?: number;
  children?: BookmarkNode[];
}

/** Every bookmark in the tree from `chrome.bookmarks.getTree()`. Folder names become tags. */
export function flattenBookmarks(tree: BookmarkNode[]): Bookmark[] {
  // Below the root are the bookmarks bar, "Other bookmarks" and so on. Those are places
  // in the browser, not topics, so their names aren't used.
  return tree
    .flatMap((root) => root.children ?? [])
    .flatMap((place) => bookmarksIn(place, []));
}

function bookmarksIn(folder: BookmarkNode, tags: string[]): Bookmark[] {
  return (folder.children ?? []).flatMap((node) =>
    node.url === undefined
      ? bookmarksIn(node, [...tags, node.title])
      : {
          url: node.url,
          title: node.title,
          tags,
          savedAt: bookmarkDate(node.dateAdded ?? 0),
        },
  );
}
