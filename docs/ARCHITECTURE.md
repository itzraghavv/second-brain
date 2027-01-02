# Architecture

How Second Brain v2 fits together, what is built, and what is only planned.
Every PR that changes the system updates this file.

**Last updated:** PR 21, clearer and editable saves

## Built so far

| Part              | State    | What is there now                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`        | Started  | A landing page for visitors, sign-in, the items API, a page that saves links and notes and lists them, says in plain words how far each one is and lets the user edit it, the state of the extension and its tokens in Settings, the Connect page, bookmark import from a file, the background worker, which also reads YouTube transcripts, a page per save with its related saves, and search, on a page and in a palette. |
| `apps/extension`  | Started  | Connects to an account with a token. Saves pages, selections, links and X posts from a popup, the right-click menu and a shortcut, and shows related saves after a save. Imports Chrome's bookmarks from its options page.                                                                                                                                                                                                   |
| `packages/shared` | Started  | Zod schemas for the API, a typed `ApiClient`, the database types generated from the schema, and the function that turns an article into plain text.                                                                                                                                                                                                                                                                          |
| `packages/core`   | Started  | The URL canonicalizer, the chunker, the Gemini and OpenAI embedding adapters, the search pipeline, the Voyage re-ranking adapter and the evaluation metrics.                                                                                                                                                                                                                                                                 |
| `supabase`        | Built    | Five tables, row-level security, functions for saving, the worker and search, the schedule that wakes the worker, and the sign-up allow list. Tests for all but the schedule.                                                                                                                                                                                                                                                |
| `eval`            | Started  | Tools to write queries, label results, and score five ways of searching and the sweeps of their settings. No queries, labels or results yet.                                                                                                                                                                                                                                                                                 |
| CI                | Built    | Lint, typecheck, tests, build and a search for server secrets in the bundles on each PR. A second job applies the migrations to a fresh Supabase and runs the database tests.                                                                                                                                                                                                                                                |
| Production        | Prepared | The deploy settings, a check for a deployed app, and the steps in [LAUNCH.md](LAUNCH.md). **Nothing is deployed yet.**                                                                                                                                                                                                                                                                                                       |

Everything below is built, except where a heading or the table above says otherwise.

## The whole system

```mermaid
flowchart LR
  ext[Chrome extension] -->|token| api
  web[Web UI] -->|session cookie| api
  subgraph vercel[Next.js on Vercel]
    api[API routes]
    worker[Worker route]
  end
  api -->|save as queued| db[(Supabase Postgres)]
  cron[pg_cron, every minute] --> worker
  api -->|right after a save| worker
  worker -->|claim, then write chunks| db
  worker --> pages[Web pages, X, YouTube]
  worker --> embed[Gemini or OpenAI embeddings]
  api -->|hybrid search| db
  api --> embed
  api --> rerank[Voyage re-ranker]
```

### Life of a save

1. The extension or web app calls `POST /api/items`, or the bookmark import. The URL is
   put in a canonical form, so saving the same page twice finds the first save.
2. The save becomes a row in `items` with status `queued`. **That row is the job**;
   there is no separate queue.
3. The worker claims rows, gets the text, splits it into chunks of about 400
   tokens, embeds them and stores them in `chunks`.
4. The row becomes `ready`. Temporary errors go back to `queued` with a growing
   delay, up to 5 attempts. Permanent errors become `failed`. Waiting for embeddings doesn't
   count as an attempt.

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> processing: worker claims it
  processing --> ready: chunks stored
  processing --> queued: temporary error
  processing --> failed: permanent error or 5 attempts
  processing --> failed: worker died 5 times
  failed --> queued: retry button
  ready --> queued: new text, or retry if a part is missing
```

### Life of a search

All of it is built; see "Search" below. Step 4, and MMR in step 5, only run in presets that
ask for them, and the app's default doesn't yet.

1. Embed the query.
2. One SQL function returns the best keyword matches (`tsvector`) and the best
   vector matches (`pgvector`), each with its rank.
3. TypeScript merges the two lists with reciprocal rank fusion (k = 60).
4. The re-ranker re-scores the top 30.
5. Chunks are grouped so each save appears once. MMR then picks a varied top 10.
6. The best passage is highlighted, and the search is logged.

Each stage can be switched off by a preset. The eval compares the presets, and the
winner becomes the default.

## Database (built)

Everything is in `supabase/migrations`. Change it only by adding a migration.

| Table            | One row is                           | A signed-in user can                      |
| ---------------- | ------------------------------------ | ----------------------------------------- |
| `items`          | A save, and its processing job       | Do anything with their own                |
| `chunks`         | A searchable piece of a save's text  | Read their own; only the worker writes    |
| `search_log`     | A search and the result clicked      | Read, add and update their own            |
| `api_tokens`     | An extension token, stored as a hash | List, rename and revoke, never see hashes |
| `allowed_emails` | An email that may create an account  | Nothing                                   |

| Function                | Does                                                                                            | Who can run it          |
| ----------------------- | ----------------------------------------------------------------------------------------------- | ----------------------- |
| `save_item`             | Saves a page or post, or adds to the earlier save of the same one                               | Signed-in users, worker |
| `claim_items`           | Leases due items to a worker, each with a new `claim_id`. Fails those whose worker died 5 times | Worker only             |
| `store_page`            | Keeps the text of a fetched page. Merges the item into an earlier save of the same page         | Worker only             |
| `finish_item`           | Stores the chunks, if they changed, and marks the item ready                                    | Worker only             |
| `wake_worker`           | Calls the worker route if there is work                                                         | The schedule            |
| `replace_chunks`        | Swaps an item's chunks and marks it ready. `finish_item` runs it                                | Worker only             |
| `hybrid_search`         | Returns keyword and vector matches with their ranks                                             | Signed-in users, worker |
| `open_item`             | Counts an opening of a save, and notes the click on the search that led to it                   | Signed-in users, worker |
| `list_tags`             | Returns a user's tags, most used first                                                          | Signed-in users, worker |
| `related_items`         | Returns the items closest to one item                                                           | Signed-in users, worker |
| `require_allowed_email` | Refuses a sign-up unless the email is on the list                                               | Supabase Auth, tests    |

**Claims.** Two workers never hold the same item at once, but an item can be claimed again
when its lease runs out, so it may be processed more than once. Each claim gets its own
`claim_id`, and only the latest one can change the item: `store_page`, `finish_item` and
`replace_chunks` change nothing for an older one. Anything else the worker writes to an item
must check `claim_id` too.

**Two ways in.** The publishable key acts as the signed-in user, and row-level
security limits it to their rows. The secret key skips row-level security, so server
code that uses it must filter by `user_id` itself.

`pnpm test:db` creates two throwaway users and checks that neither can reach the other's
data, in the database or through the API with a token. It runs against whatever database
`apps/web/.env.local` points to, and deletes the users afterwards. Variables that are
already set in the shell win over that file, so check where they point first. On a local
database the tests also claim whatever is in the queue.

## Sign-in (built)

```mermaid
sequenceDiagram
  participant B as Browser
  participant W as Web app
  participant S as Supabase Auth
  B->>W: Continue with GitHub, or email
  W->>S: Start sign-in
  S-->>B: GitHub page, or an emailed link
  Note over S: New account: is the email on the allow list?
  B->>W: /auth/callback with a one-time code
  W->>S: Swap the code for a session
  W-->>B: Session cookie, then the home page
```

- **Session:** lives in cookies that page scripts can't read. `src/proxy.ts` refreshes it
  on each request and sends visitors without one to `/login`.
- **Landing page:** the exception is `/`. Visitors see `src/app/welcome` there, and members see
  their saves. The proxy picks which, so the address is the same and the landing page can be
  static. Its pile of saves is made up: it calls no API, and its searches have fixed answers.
  [DESIGN.md](DESIGN.md) has its design rules.
- **Access check:** the proxy is only a convenience. Each page calls `requireUser()` from
  `src/server/auth.ts`, and row-level security is the last line.
- **Allow list:** Supabase Auth calls `require_allowed_email` before it creates an account.
  The hook has to be switched on per project, so development can stay open.
- **Magic links** only work in the browser that asked for them.

## Extension tokens (built)

The extension can't use the browser session, so it signs in with a token of its own.

```mermaid
sequenceDiagram
  participant E as Extension
  participant P as Connect page
  participant A as API
  E->>P: Connect opens /extension/connect
  Note over P: Needs a signed-in session
  P->>A: POST /api/tokens
  A-->>P: The token, this one time
  P->>E: Chrome message with the token
  E-->>P: Stored
  E->>A: Later requests, with Authorization: Bearer
  A-->>E: 401 once the token is revoked
```

- **The token** is `sb_pat_` and 32 random bytes. The database keeps only its SHA-256 hash,
  so it can be shown once and never again.
- **Fallback:** a token made by hand in Settings can be pasted into the extension's options.
- **Who can send one:** Chrome only lets the web app the extension was built for message it,
  and the extension checks the sender again. The manifest's `key` fixes the extension's ID,
  so the page knows where to send. `EXTENSION_ID` in `packages/shared` must match it.
- **In the extension**, all of this is in `lib/connection.ts`. `getApi()` returns a client that
  sends the token. After a 401 it marks the connection as refused, so the user is asked to
  reconnect.
- **Is it connected?** Settings asks the extension itself, with a `status` message. The extension
  checks its token with `GET /api/me` and answers with the account's ID, so a revoked token or
  another account shows. A build from before PR 21 doesn't answer, and Settings says so.
- **On the server**, `resolveAuth` in `src/server/auth.ts` accepts a session or a token.
  A route takes tokens only if it passes `{ tokens: true }` to `withAuth`. Any other route
  answers 403, not 401, so the extension doesn't drop a token that still works.
- **No row-level security here:** a request with a token uses the secret key, so each query
  must filter by `user_id`. `tokens.db.test.ts` runs the real routes with one user's token
  against another user's data. **Add every new route that takes tokens to it.**

| Route              | Method | Does                                           | Takes a token |
| ------------------ | ------ | ---------------------------------------------- | ------------- |
| `/api/tokens`      | GET    | Lists the tokens that still work               | No            |
| `/api/tokens`      | POST   | Creates one, and returns it this once          | No            |
| `/api/tokens/[id]` | DELETE | Revokes one, from the next request on          | No            |
| `/api/me`          | GET    | Says whose account the token or session is for | Yes           |

## Saving (built)

`POST /api/items` takes a link, a note, or both.

1. `packages/core` turns the link into its **canonical form**: no tracking parameters,
   `www.`, trailing slash or `#section`, and one form per YouTube video or X post. It only
   identifies the page. The original address is what gets opened and fetched.
2. The `save_item` function inserts the save, or finds the earlier one with the same
   canonical form. It is one database call, so two saves at once can't collide.
3. For a page saved before, the new note, selection and tags are **added** to the earlier
   save. If there is new text to search, the save goes back to `queued`.
4. The page's text from the first save stays, unless it was too short to use (up to 200
   characters) and the new one is longer.

The worker can replace the canonical form by the page's real address. `metadata.aliases` keeps
the earlier ones, and `save_item` and a search for an address look there too.

| Route                   | Method | Does                                                            | Takes a token |
| ----------------------- | ------ | --------------------------------------------------------------- | ------------- |
| `/api/items`            | GET    | Lists saves, newest first. Filters: source, status, tag, opened | Yes           |
| `/api/items`            | POST   | Saves. Answers 200 with `duplicate: true` for an earlier save   | Yes           |
| `/api/items/[id]`       | GET    | One save, with its number of chunks                             | Yes           |
| `/api/items/[id]`       | PATCH  | Changes the title, note or tags                                 | No            |
| `/api/items/[id]`       | DELETE | Deletes the save and its chunks                                 | No            |
| `/api/items/[id]/retry` | POST   | Queues a save again if it failed, or if a part of it is missing | No            |

Routes are thin: `src/server/api.ts` checks the user and the request, and
`src/server/items.ts` holds the queries. Every query there filters by `user_id` itself,
because extension tokens skip row-level security.

**What the user sees.** `describeStatus` in `src/lib/item-status.ts` is the one place that turns a
save's state into words. The names in the database never reach the user.

| In the database          | On the screen                                         |
| ------------------------ | ----------------------------------------------------- |
| `queued`, `processing`   | "Reading the page", or the post, video or note        |
| `queued` with an `error` | "Trying again soon", and why                          |
| `ready`                  | Nothing: the save is done                             |
| `ready` with an `error`  | "Partly searchable", and why, with a Try again button |
| `failed`                 | "Couldn't read it", and why, with a Try again button  |

**Editing.** `item-editor.tsx` puts a form for the title, note and tags in the place of a save, in
the list and on its own page. It sends only what changed. A new title or note queues the save
again, because both are searched; new tags don't. The link can't be changed, because it identifies
the save.

After a save, retry or edit, the same request starts the worker for that one save, once the
response is sent (`processSoon`).

## Saving from the browser (built)

| From                   | Saves                                                  | Reply                     |
| ---------------------- | ------------------------------------------------------ | ------------------------- |
| Popup                  | The page, with a title, note and tags the user can set | In the popup              |
| Right-click menu       | The page, the selected text on it, or a link           | Badge on the icon: ✓ or ✗ |
| Shortcut (Alt+Shift+S) | The page, and any selected text                        | Badge on the icon: ✓ or ✗ |
| "Save this post", on X | The post that was right-clicked                        | Badge on the icon: ✓ or ✗ |
| Shortcut, on X         | The post under the cursor, or else the page            | Badge on the icon: ✓ or ✗ |

```mermaid
sequenceDiagram
  participant P as Popup
  participant B as Background script
  participant T as Page
  participant W as Web app
  P->>T: Run capture.js
  T-->>P: Title, article text, selected text
  P->>B: Save this, with the note and tags
  B->>W: POST /api/items with the token
  W-->>B: The save, and whether it was there before
  B-->>P: "Saved" or "Already saved on 27 Dec 2026"
```

- **Reading the page:** `lib/capture.ts` finds the article with Readability, or takes all
  visible text if there is none. Because this happens in the user's own tab, it also works
  on pages behind a login. A saved link has no text; the worker will fetch it.
- **Text format:** `article-text.ts` in `packages/shared` separates paragraphs with a blank line and marks
  headings with `#` to `###`, which is what the chunker (PR 8) splits on.
- **Who sends:** always the background script. Chrome destroys the popup, and its requests,
  when the user clicks elsewhere. The menu and shortcut skip the popup and start there.
- **Access to pages:** only the current tab, and only when the user saves (`activeTab`).
- **Errors:** a 401 turns the popup's form into a Reconnect button. After a silent save, ✗
  stays on the icon and its tooltip gives the reason.

## Posts on X (built)

```mermaid
flowchart TD
  user[Shortcut, menu or popup on X] --> script[x.content.ts: which post is meant?]
  script -->|post read| full[Text, author, address, image descriptions]
  script -->|only its address is known| link[The link]
  full --> api[POST /api/items]
  link --> api
  api --> worker{Text from the browser?}
  worker -->|yes| ready[Chunk and embed]
  worker -->|no: degraded| embed[publish.x.com/oembed] --> ready
```

- **Which post:** a small script runs on `x.com` and `twitter.com` only, and remembers the post
  under the cursor and the one last right-clicked. On the page of a single post, the popup and
  "Save page" take that post, never the replies.
- **What is read:** `lib/x-post.ts` takes the text, the author, the post's address, image
  descriptions and a quoted post. A post has no title, so it gets the author and first words.
- **When X changes its page:** every selector is in `lib/x-selectors.ts`, tested against a page
  written by hand after X's markup. If a post can't be read, its link is saved, and the icon's
  tooltip says so. If even the address is unclear, nothing is saved, rather than the wrong post.
- **Degraded:** without text from the browser, `metadata.capture` is `degraded` (a trigger sets
  and clears it). That is also so for saved links and imported bookmarks of posts. X's public
  embed cuts long posts, and leaves out quoted posts and images.
- **Getting better text:** X also cuts long posts in the timeline. Saving the post again from its
  own page replaces the text with the longer one.

## Importing bookmarks (built)

Two ways in, one route. Both turn bookmarks into the same list, and `importBookmarks` in
`packages/shared` sends it in batches of 500.

```mermaid
flowchart LR
  file[HTML file on /import] -->|read in the browser| list[List of bookmarks]
  chrome[chrome.bookmarks, extension options] --> list
  list -->|batches of 500| api[POST /api/imports/bookmarks]
  api -->|one insert per batch| items[(items, queued)]
```

| Route                    | Method | Does                                                      | Takes a token |
| ------------------------ | ------ | --------------------------------------------------------- | ------------- |
| `/api/imports/bookmarks` | POST   | Saves up to 500, and counts added, already saved, skipped | Yes           |

- **The file is read in the browser** by `src/lib/bookmark-file.ts` and never uploaded.
  Exports hold every site's icon and can be larger than Vercel accepts in one request.
- **What is kept:** address, title, the date it was bookmarked (as `saved_at`), and the
  folders it is in, as tags.
- **Repeats:** a page that was saved before, or is in the list twice, is counted and left as
  it is. Unlike a save, an import never adds to an earlier one.
- **Skipped:** anything that isn't a web page, such as `javascript:` bookmarks, and addresses
  that are too long. One bad bookmark never stops the rest.
- **If a batch fails,** the earlier ones stay. Importing again picks up the rest.
- **Permission:** the extension asks for `bookmarks` when the user clicks Import, not when it
  is installed.

## The worker (built)

Turns `queued` saves into `ready` ones. The code is in `apps/web/src/server/worker`.

```mermaid
flowchart TD
  save[A save, edit or retry] -->|that save, right away| claim
  cron[Schedule, every minute] --> drain[POST /api/jobs/drain] -->|oldest first, 4 at a time| claim
  dev[pnpm worker:dev] --> drain
  claim[claim_items] --> text{Text at hand?}
  text -->|from the browser, or an earlier attempt| chunk[Chunk]
  text -->|no| fetch[Fetch the page, find the article]
  fetch --> store[store_page] --> chunk
  store -->|same page as another save| merged[Merged]
  chunk -->|unchanged| ready[finish_item: ready]
  chunk -->|new text| embed[Embed] --> ready
```

| File              | Does                                                                                     |
| ----------------- | ---------------------------------------------------------------------------------------- |
| `index.ts`        | Drains the queue, or processes one save after a response                                 |
| `process.ts`      | Takes one save through all steps, and decides what an error means                        |
| `extract.ts`      | Gets the text of a save. YouTube videos go to `youtube.ts`. X posts go to `read-post.ts` |
| `fetch-page.ts`   | Fetches a page safely. `public-address.ts` says which addresses are allowed              |
| `read-page.ts`    | Finds the article with Readability, or else takes the page's text and description        |
| `page-address.ts` | Decides the page's canonical address after redirects                                     |
| `read-post.ts`    | Gets a public X post from the embed address                                              |
| `youtube.ts`      | Gets a video's title, channel, description and transcript                                |
| `transcript.ts`   | Keeps a transcript with its times in the item's one text column                          |

**What an error does**

| Problem                                                 | Result                                                                                               |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Page gone, refused, too large, not a web page, or empty | `failed` at once. With a note or selection, it becomes `ready` with only those, and `error` says why |
| Timeout, rate limit, server error                       | `queued` again after 1, 2, 4, then 8 minutes, or longer if the site asks. After 5 attempts, as above |
| The worker dies                                         | Claimed again when the lease ends (5 minutes). `failed` after 5 attempts                             |
| Embedding is down or busy                               | `queued` for 2 minutes, or longer if it asks, without counting the attempt. This run stops           |
| Wrong embedding key or empty budget                     | `queued` for 10 minutes, without counting the attempt. This run stops                                |
| No embedding key                                        | Nothing is claimed                                                                                   |

- **Safe fetching:** only `http(s)` to public addresses. The check runs when the connection is
  made, on the address that is really used, and again for each redirect. At most 5 redirects,
  15 seconds and 5 MB after decompression.
- **Polite fetching:** one run opens one page per site at a time, with a second in between.
- **Merging:** if a page turns out to have the address of another save, its note, selection and
  tags move there and the row is deleted. The lost address is kept in `metadata.merged_urls`.
  Home pages, login pages and the like never count as the page's address, because many dead
  links lead to the same one. After a redirect, neither does an address that looks like a
  section, such as `/blog`. `page-address.ts` would rather keep a page twice than lose one.
  Importing such a bookmark again adds it, and the worker merges it.
- **Unchanged text:** `content_hash` covers the finished chunks, so also the title, note,
  selection and the chunker's rules. If it is the same, and so is the model, nothing is
  embedded.
- **Time:** a run claims saves for 3 minutes and may last 5, the most that Vercel's free plan
  allows. The next run continues. Several can run at once.
- **Schedule:** `wake_worker` runs every minute through `pg_cron`. It calls the route only if
  something is due and the vault holds `worker_url` and `worker_secret` (README, "Worker").
- **Access:** the route needs `WORKER_SECRET` in the `x-worker-secret` header, or answers 401.

### YouTube videos

```mermaid
flowchart LR
  video[Video] --> player[Player data] -->|captions| transcript[Transcript with times]
  player -->|no captions| about[Title and description]
  player -->|refused| public[oEmbed and the video's page] --> about
```

- **No official way:** YouTube only gives a transcript to the video's owner. `youtube.ts` makes
  the request that YouTube's own Android app makes. YouTube can change it or refuse it at any
  time, and refuses servers more often than home connections. **If transcripts stop, look here
  first.** It doesn't try to get around a refusal.
- **Without a transcript**, the save is `ready` with the title and description. If YouTube
  refused, rather than the video having no captions, `error` says so. If it was only busy, the
  save is tried 3 times first.
- **Which captions:** the language that is spoken, and captions written by people before
  automatic ones.
- **Times:** `chunks.metadata.t_start` is the second a chunk begins, and `hybrid_search` returns
  it as `chunk_metadata`. Search results link to it with `&t=<seconds>s`.
- **Stored text:** `content_text` holds the description, then `# Transcript` and one line per
  caption, such as `[75] and then we`. So a later attempt doesn't ask YouTube again.
- **Trying again:** if YouTube refused, `metadata.transcript` is `missing`. Then each time the
  save is processed, it asks once more. The Try again button on the save does that.
- **Text from the browser** isn't used, unless nothing else can be read: on a video's page it is
  mostly comments and other videos.

## Related saves (built)

After a save, the popup shows up to 3 earlier saves about the same thing. The save's own page,
`/items/[id]`, shows up to 5. "Details" in the list opens that page.

```mermaid
sequenceDiagram
  participant P as Popup
  participant A as API
  participant W as Worker
  P->>A: Save (through the background script)
  A->>W: Process this one now
  loop Every second, for up to a minute
    P->>A: GET /api/items/[id]
  end
  W-->>A: ready
  P->>A: GET /api/items/[id]/related
  A-->>P: The closest saves
```

| Route                     | Method | Does                                       | Takes a token |
| ------------------------- | ------ | ------------------------------------------ | ------------- |
| `/api/items/[id]/related` | GET    | Up to 5 saves, closest first. Can be empty | Yes           |

- **Closeness** is the cosine similarity of the two saves' embeddings, each the average of its
  chunks. It costs no extra embedding.
- **The floor:** saves below 0.35 are left out, so an unusual save shows none instead of bad
  ones. `MIN_SIMILARITY` in `src/server/items.ts` is a starting value that has not been tuned on
  real saves. It depends on the embedding model.
- **Whose saves:** `related_items` goes by the owner of the save it is given, so the route first
  checks that the save belongs to the caller.
- **Index:** the filter on the user runs after the index scan, so `related_items` keeps scanning
  until it has enough rows (`hnsw.iterative_scan`). Without that, other users' closer saves
  could leave it with none. `create or replace` drops this setting, so set it again there.
- **While waiting:** the popup asks the API itself; closing it only stops the asking. A 404
  means the save was merged into an earlier one of the same page. `lib/related.ts` decides
  when to stop.

## Chunking and embedding (built)

Both live in `packages/core`. The worker calls them in this order:

```mermaid
flowchart LR
  save[Text, note, selection] --> chunkItem --> embeddingText --> embed[embedder.embed] --> finish_item
```

**The chunker** (`chunker.ts`) is one function, `chunkItem`. Sizes are in tokens.

| Rule          | Value                                                                                   |
| ------------- | --------------------------------------------------------------------------------------- |
| Size          | Fills up to 400, never more than 512. Up to 512 in total stays one chunk                |
| Where it cuts | At a heading or paragraph; inside a paragraph only if it is too long, between sentences |
| Smallest      | 120, so short sections share a chunk. The last chunk of a text can be smaller           |
| Overlap       | The last 60 or so are repeated in the next chunk, as whole sentences                    |
| Your words    | The selection and note come first, in a chunk of their own                              |
| Transcripts   | Lines are grouped by the minute, and `metadata.t_start` says where the chunk begins     |
| Limit         | 300 chunks. After that, `truncated` is true                                             |

- **Context:** each chunk also gets "title | site | heading". It is embedded in front of the
  text and weighs more in keyword search, so a passage is found by what the page is about.
- **Token counts** come from `gpt-tokenizer`, with the encoding OpenAI's model uses.

**The embedder** is an interface (`embedder.ts`) with two adapters. `chooseEmbedder` picks the one
whose key is set, Gemini's first, for the app, the worker and the eval alike. Vectors of different
models can't be compared, so after a switch every save has to be processed again (README, "Worker").

| Adapter              | Model                    | Texts per request | Good to know                                                                                               |
| -------------------- | ------------------------ | ----------------- | ---------------------------------------------------------------------------------------------------------- |
| `gemini-embedder.ts` | `gemini-embedding-2`     | 50                | Free, with low limits per minute and day. Marks each text as a search or a document, as the model asks for |
| `openai-embedder.ts` | `text-embedding-3-small` | 96                | Needs prepaid credit                                                                                       |

Neither retries, because the job queue does that. Gemini's keeps what it finished before a failure, so
a long text goes on where it stopped, as long as the server process lives. A failure is an
`EmbeddingError` (a `ServiceError`, like the re-ranker's `RerankError`) whose `kind` says what to do:

| Kind        | Example                           | What the worker does                                |
| ----------- | --------------------------------- | --------------------------------------------------- |
| `temporary` | Rate limit, timeout, server error | Queue it again, after `retryAfterMs` if that is set |
| `setup`     | Wrong key, budget used up         | Stop, and don't blame the save: all would fail      |
| `input`     | The service refuses this text     | Mark the save failed                                |

## Search (built)

`GET /api/search` finds saves by words and by meaning. The pipeline is in
`packages/core/src/search`, so the web app and the eval run the same code.
`apps/web/src/server/search.ts` calls it for the signed-in user and writes the log.

```mermaid
flowchart LR
  q[Query] -->|an address?| url[Look up the save]
  url -->|found| out[Results]
  url -->|not saved| embed
  q --> embed[Embed the query] --> sql[hybrid_search: 50 chunks by words, 50 by meaning]
  sql --> rrf[Merge by rank] --> rerank[Re-rank the top 30, by preset] --> group[Best chunk per save]
  group --> mmr[Vary the results, by preset] --> passage[Top 10: cut and mark the passage] --> out
  out --> log[(search_log)]
```

| Route         | Method | Does                                    | Takes a token |
| ------------- | ------ | --------------------------------------- | ------------- |
| `/api/search` | GET    | Searches the caller's saves and logs it | Yes           |

| Parameter         | Means                                                                             |
| ----------------- | --------------------------------------------------------------------------------- |
| `q`               | The search, up to 500 characters                                                  |
| `sources`, `tags` | Repeat for several: `tags=a&tags=b`. A save needs one of the sources and tags     |
| `from`, `to`      | Saved at or after `from`, and before `to`. Dates with a time and zone             |
| `opened`          | `true` or `false`                                                                 |
| `preset`          | One of the presets below. The default is `hybrid`                                 |
| `debug=1`         | Adds each result's rank in both lists, its merged score and the re-ranker's score |

| Preset              | Lists   | Re-ranks | Varies the results |
| ------------------- | ------- | -------- | ------------------ |
| `keyword`           | Words   | No       | No                 |
| `vector`            | Meaning | No       | No                 |
| `hybrid`            | Both    | No       | No                 |
| `hybrid_rerank`     | Both    | Yes      | No                 |
| `hybrid_rerank_mmr` | Both    | Yes      | Yes                |

`DEFAULT_PRESET` in `config.ts` says which one the app uses. **`hybrid` is a placeholder, not
the winner of a comparison.** That needs the labeled queries; see "Evaluation".

| File                 | Does                                                                         |
| -------------------- | ---------------------------------------------------------------------------- |
| `config.ts`          | The settings of a search, and the presets that name them                     |
| `index.ts`           | Runs the stages and times each one                                           |
| `rank.ts`            | Merges the lists by rank, and keeps the best chunk of each save              |
| `mmr.ts`             | Picks varied results                                                         |
| `passage.ts`         | Picks about 280 characters around the query's words, and says where they are |
| `embedding-cache.ts` | Remembers the vectors of the last 500 queries                                |

- **What matched:** `matchedBy` and the debug ranks are about the passage that is shown, not
  about the save's other chunks.
- **Marked words** come from a simple rule for word endings, so they can differ slightly from
  what Postgres matched. A passage found only by meaning often has none.
- **Re-ranking:** Voyage's `rerank-3` reads the query next to each of the best 30 chunks, with
  their context, and scores them. That can also change which passage a save shows. The other
  chunks stay behind these 30, so there are 10 results even if a few saves have most of them.
  Voyage is behind the interface in `reranker.ts`, with one adapter, `voyage-reranker.ts`.
- **Varied results (MMR):** results are picked one by one. Each pick has the best mix of a good
  match (stretched to 0..1) and little likeness to the earlier picks (cosine of the saves'
  vectors). `lambda` sets the mix, 0.7 for now. The first result never changes. The stage's time
  includes getting up to 30 vectors from the database.
- **Without Voyage:** if re-ranking fails, takes over 5 seconds or has no key, the search answers
  with `hybrid`. As with embeddings, `preset`, `notice` and the log say so, and the eval stops instead.
- **Without embeddings:** if the query can't be embedded within 5 seconds, or there is no key, the
  search uses words only. `preset` and `notice` in the answer say so, and the log has the
  preset that really ran. The pipeline itself throws instead, so the eval can't mix them up.
- **The keyword list needs every word** of the query, except filler such as "the". A long
  description often matches nothing there, and then only the vector list counts.
- **The vector list always has the nearest chunks,** however far away. There is no cut-off, so
  a search for something that was never saved still returns results.
- **Speed:** Postgres scores all of the user's chunks instead of using the keyword and vector
  indexes. The filters make it expect few rows. Results are exact, and took about 55 ms for
  4,700 chunks of random test data on a local database. The time grows with the library; if
  it gets too slow, `hybrid_search` needs rewriting so that Postgres plans without unused filters.
- **Videos** open at the matching moment if the chunk has `metadata.t_start`.

### Search page and palette

Two ways to search, both through `GET /api/search`:

- **`/search`** searches on Enter and after each filter change. Its address holds the whole
  search, also `preset` and `debug`, so it can be bookmarked and gone back to. `lib/search-query.ts` reads and writes it.
- **The palette** opens on any page with Ctrl+K (⌘K on a Mac) or the button in the header. It
  searches after a 300 ms pause in the typing. Its last line opens the same search on the page.

| File                           | Does                                                              |
| ------------------------------ | ----------------------------------------------------------------- |
| `app/(app)/search-palette.tsx` | The palette, its shortcut and its keyboard control                |
| `app/(app)/search/`            | The page: `search-view`, `filters`, `result` and `debug`          |
| `app/(app)/use-search.ts`      | Asks the API, and drops answers that a newer search has overtaken |
| `app/(app)/result-parts.tsx`   | The link and the marked passage, used by both                     |
| `lib/search-query.ts`          | Turns the page's address into a search and back                   |

- **Days** in the filter are the reader's own. That is why the browser runs the search and not
  the server, which doesn't know the time zone. `to` includes the whole last day.
- **Labels on a result:** "Words" is the keyword list, "Meaning" the vector list, and "Address"
  a search for the page's address.
- **`/search?...&debug=1`** shows the preset, the time of each stage, and each result's rank in
  both lists (`kw #3 · vec #12 · fused 0.0301`).

### Opening a save

```mermaid
sequenceDiagram
  participant B as Browser
  participant O as /o/[id]
  participant D as Postgres
  B->>O: Click, with the search (s) and the moment of a video (t)
  O->>D: open_item
  Note over D: open_count and last_opened_at on the save,<br/>clicked_item_id and clicked_rank on the search
  O-->>B: Redirect to the page, or to /items/[id] for a note
```

- Links to saves in the web app go through `/o/[id]`; `openHref` makes them. The "Opened" filter
  depends on it. Opening a related save from the extension's popup goes straight to the page and
  isn't counted.
- The rank comes from the logged results, not from the link. If several results of one search
  are clicked, the last one counts.

## Evaluation (built, no queries yet)

`eval` measures the search above on the owner's own saves. [eval/README.md](../eval/README.md)
says how to use it and what the numbers mean. The queries and labels don't exist yet, because
only the owner can write them.

```mermaid
flowchart LR
  add[eval:add] --> private[(eval/private, not in git)]
  sample[eval:sample] --> private
  private --> pool[eval:pool: top 10 of every preset and sweep] --> label[eval:label: grade 0 to 3] --> private
  private --> publish[eval:publish: may it be public?] --> files[(queries.jsonl, qrels.jsonl)]
  files --> run[pnpm eval] --> results[results.md]
```

- **Same code as the app:** the tools call `search()` from `packages/core`, with the secret key
  and one user's id. The formulas are in `packages/core/src/metrics.ts`.
- **Labels name a save by its canonical address,** or `note:<id>` for a note, so they survive
  processing or saving it again. If a save was merged into another, its label follows. A label
  whose save is gone doesn't count, and the report says how many there are.
- **Privacy:** the tools work on `eval/private`. Only `eval:publish` writes the committed files,
  and only with queries the owner said yes to, seeing all their answers. A new answer asks again.
  A private query is left out whole, because without one of its answers, finding that page would
  count as a mistake.
- **Scores repeat, times are real:** scores use the query vectors and re-ranker scores
  kept in `eval/.cache`. Times come from three more passes that call the embedding service and Voyage each time,
  with the presets taking turns.
- **Wrong comparisons are refused:** a run stops if chunks were embedded with another model, or
  if labels changed since they were published.
- **To compare something new,** add a preset, or a row in `SWEEPS` in `eval/src/configs.ts`.
  Then pool and label again, because a result without a label counts as wrong. The first config
  is the one others are compared with.
- **Sweeps** change one setting at a time: k of the rank fusion (20, 60, 100, on `hybrid`) and
  lambda (0.5, 0.7, 0.9, on `hybrid_rerank_mmr`). They are scored but not timed.
- **Choosing the default preset** is still open. [eval/README.md](../eval/README.md) has the steps.

## Production (prepared, not deployed)

[LAUNCH.md](LAUNCH.md) has the steps, the launch checklist and the queries that measure it.

```mermaid
flowchart LR
  main[main branch] -->|every push| vercel[Vercel, Mumbai]
  repo[supabase/migrations] -->|by hand: db push --remote| db[(sb-prod, Mumbai)]
  vercel <--> db
  db -->|every minute, if work is due| vercel
  build[Extension build with WXT_APP_URL] --> chrome[Loaded unpacked in Chrome]
  chrome --> vercel
```

- **Two Supabase projects:** `sb-dev` for development and tests, `sb-prod` for real saves. The repo
  stays linked to dev, and a push to production names its project.
- **`apps/web/vercel.json`** puts the functions next to the database, and installs only what the web
  app needs.
- **Migrations aren't part of a deploy.** When a change needs both, push the migration first.
- **`pnpm check:bundles`** searches the web app's scripts and ready-made pages, and the extension, for
  the names and values of the server secrets and for anything shaped like a key. CI builds with
  made-up secrets, so a value that a bundler copied in is found too. It can't see what a page
  puts in its answer while the app runs; `server-only` and reviews guard that. **Add every new
  server secret to its list.**
- **`pnpm check:deploy <address>`** checks a deployed app from the outside: what is open, what is
  closed, that the database answers, and the region.

## Where code goes

| Folder            | Holds                                            | May import           |
| ----------------- | ------------------------------------------------ | -------------------- |
| `apps/web`        | UI, API routes, worker route                     | `core`, `shared`     |
| `apps/extension`  | Capture in the browser                           | `shared`             |
| `packages/core`   | Canonicalizer, chunker, search pipeline, metrics | `shared`             |
| `packages/shared` | Types, zod schemas, API client                   | nothing in this repo |
| `eval`            | Queries, labels, eval runner, results            | `core`, `shared`     |
| `supabase`        | Migrations, SQL functions and their tests        | `shared` (tests)     |
| `scripts`         | Command-line helpers for development and launch  | nothing in this repo |

`core` exists so the web app and the eval run the same search code. The packages
ship TypeScript source with no build step; Next.js and WXT compile it.

## Decisions

| Decision                                                                    | Why                                                                                              |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| A post on X is saved without its date                                       | Nothing uses it yet                                                                              |
| Supabase for database, auth, search, queue and schedule                     | One service, and row-level security covers all data                                              |
| `items` rows are the job queue, claimed with `FOR UPDATE SKIP LOCKED`       | No extra service; a crashed job is picked up again when its lease expires                        |
| Database functions run with the caller's rights, not their owner's          | Row-level security still applies when a signed-in user calls them                                |
| Saving again during processing leaves the item `queued`                     | `replace_chunks` only marks a `processing` item ready, so the new text is still processed        |
| Supabase's new publishable and secret keys                                  | The older `anon` and `service_role` keys are being retired                                       |
| Rank fusion in TypeScript, not SQL                                          | The eval can change settings without a migration                                                 |
| Gemini or OpenAI embeddings, both with 1536 dimensions                      | Gemini has a free plan, OpenAI has no daily limit; the same size means no change to the database |
| `gpt-tokenizer` instead of the plan's `js-tiktoken`                         | Same counts, but over 100 times faster on Chinese or Japanese text, which could stall the worker |
| Voyage for re-ranking                                                       | Its free allowance covers repeated eval runs                                                     |
| Our own YouTube requests instead of the plan's transcript library           | The library gives no description, always takes the first language and skips our safe fetching    |
| `linkedom` instead of the plan's `jsdom`                                    | Smaller and faster to start, and Next.js can bundle it, which `jsdom` often breaks on Vercel     |
| A page that can't be read still becomes ready if it has a note or selection | The user's own words are worth finding                                                           |
| The schedule is in a migration, with its address and secret in the vault    | Every project gets it, and no secret is committed                                                |
| Extension signs in with a revocable token                                   | Simpler than sharing a login session with an extension; only the hash is stored                  |
| An extension build talks to one web app address                             | A token can only ever be sent to the app that made it                                            |
| Signing in runs on the server, with no Supabase client in the browser       | The session stays out of reach of page scripts                                                   |
| Only allow-listed emails can sign up in production                          | Strangers can't spend the API budget                                                             |
| Saving a page again adds the new note or selection to the existing save     | Nothing the user typed is lost                                                                   |
| The extension sends the page's own address, not its `rel=canonical` link    | Pages that change without reloading can keep the previous page's link in place                   |
| Importing a page that was saved before changes nothing                      | An import can be repeated, or continued after an error                                           |
| Bookmark folders become tags, except the browser's own top folders          | It is the only sorting the user did, and the tag filter can use it                               |
| Varied results compare whole saves, not chunks                              | Two saves of one story can match with different passages, and the save's vector is there already |
| `hybrid` stays the default until the eval has run                           | No preset has been measured, and re-ranking adds a paid call to every search                     |
| Opening a save goes through our own address                                 | Counts every opening, also in a new tab, without depending on a script in the page               |
| Search falls back to words only if the query can't be embedded              | A weaker search beats an error                                                                   |
| Labels are graded in private files, and published per query                 | Addresses of personal saves stay out of git, and the scores still match what is committed        |
| `jiti` runs the eval scripts                                                | They import TypeScript from `packages`. It was already installed as a part of ESLint             |
| Production keys are set for Vercel's production only                        | A preview of an unfinished branch can't change real saves                                        |
| Vercel installs with Corepack                                               | Its docs only promise pnpm 9 or 10 for our lock file, and the repo pins 12                       |
| v1 kept as the branch `v1-legacy`                                           | Full rewrite in the same repo without losing the old code                                        |
| A random `claim_id` per claim, not the `attempts` count                     | Saving a page again resets `attempts`, so an old worker could match a newer claim                |
| A doubtful redirect keeps the saved address                                 | A page that is there twice is a smaller problem than two pages merged into one                   |
| A revoked token can't be un-revoked, enforced by a trigger                  | A signed-in user may edit their tokens, and revoking has to be final                             |

## PR map

| PR  | Delivers                                                                                            | State     |
| --- | --------------------------------------------------------------------------------------------------- | --------- |
| 1   | `v1-legacy` branch, repo layout, CI                                                                 | Merged    |
| 2   | Supabase projects, first migration, data-isolation tests                                            | Merged    |
| 3   | Sign-in and protected layout                                                                        | Merged    |
| 4   | URL canonicalizer, items API, list page, notes                                                      | Merged    |
| 5   | Extension tokens and Connect page                                                                   | Merged    |
| 6   | Extension popup, page capture, right-click menu, shortcut                                           | Merged    |
| 7   | Bookmark import                                                                                     | Merged    |
| 8   | Chunker and embeddings                                                                              | Merged    |
| 9   | Worker, web extraction, retries, Failed tab                                                         | Merged    |
| 10  | X post capture                                                                                      | Merged    |
| 11  | YouTube extraction                                                                                  | Merged    |
| 12  | Hybrid search pipeline and API                                                                      | Merged    |
| 13  | Search page, ⌘K palette, filters, debug panel                                                       | Merged    |
| 14  | Eval metrics, labeling tools, 50 queries                                                            | Merged    |
| 15  | Re-ranking, MMR, production preset                                                                  | Merged    |
| 16  | Related saves                                                                                       | Merged    |
| 17  | Launch preparation: deploy settings and steps, README, checks. The deploy, results and video follow | Merged    |
| 18  | Fixes from the review of PRs 2 to 17                                                                | Merged    |
| 19  | Free embeddings with Gemini                                                                         | Merged    |
| 20  | Landing page for signed-out visitors                                                                | Merged    |
| 21  | Plain words for the state of a save, editing, the extension's state in Settings                     | In review |
