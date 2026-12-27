import { bookmarkDate, type Bookmark } from "@sb/shared";

/**
 * Reads the HTML file that browsers export bookmarks to. Folder names become tags.
 * Runs in the browser: nothing in the file is loaded or executed.
 *
 *   <DT><H3>Folder</H3>
 *   <DL><p>
 *     <DT><A HREF="https://…" ADD_DATE="1600000000">Title</A>
 *   </DL><p>
 */
export function parseBookmarkFile(html: string): Bookmark[] {
  const page = new DOMParser().parseFromString(html, "text/html");
  const bookmarks: Bookmark[] = [];
  const folderNames = new Map<Element, string>();
  let heading: Element | null = null;

  for (const element of page.querySelectorAll("h3, dl, dt > a[href]")) {
    if (element.matches("h3")) {
      heading = element;
    } else if (element.matches("dl")) {
      // A folder's list follows its heading.
      if (heading && !isTopFolder(heading)) {
        folderNames.set(element, heading.textContent);
      }
      heading = null;
    } else {
      // An empty folder may have no list, and must not name the next one.
      heading = null;
      bookmarks.push({
        url: element.getAttribute("href") ?? "",
        title: element.textContent,
        tags: [...foldersAround(element, folderNames), ...ownTags(element)],
        savedAt: bookmarkDate(Number(element.getAttribute("add_date")) * 1000),
      });
    }
  }
  return bookmarks;
}

/** The bookmarks bar and "Other bookmarks" are places in the browser, not topics. */
function isTopFolder(heading: Element): boolean {
  return (
    heading.hasAttribute("personal_toolbar_folder") ||
    heading.hasAttribute("unfiled_bookmarks_folder")
  );
}

/** Names of the folders a bookmark is in, outermost first. */
function foldersAround(link: Element, names: Map<Element, string>): string[] {
  const folders: string[] = [];
  let list = link.closest("dl");
  while (list) {
    const name = names.get(list);
    if (name) folders.unshift(name);
    list = list.parentElement?.closest("dl") ?? null;
  }
  return folders;
}

/** Firefox writes a bookmark's own tags next to its address. */
function ownTags(link: Element): string[] {
  return link.getAttribute("tags")?.split(",") ?? [];
}
