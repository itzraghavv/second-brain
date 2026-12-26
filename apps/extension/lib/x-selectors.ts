// Where things are on x.com. X has no stable markup, so if posts stop saving with their
// text, this is the file to fix, together with the page in x-post.test.ts.

/** A post. The second one is a net for when X renames the first. */
export const POST = '[data-testid="tweet"], article';

/** Links to a post. The one around the time leads to the post itself. */
export const POST_LINK = 'a[href*="/status/"]';

/** Name and handle. A quoted post has its own. */
export const AUTHOR = '[data-testid="User-Name"]';

export const TEXT = '[data-testid="tweetText"]';

export const IMAGE = '[data-testid="tweetPhoto"] img[alt]';

/** What X puts in `alt` if the author gave no description. */
export const NO_DESCRIPTION = "Image";
