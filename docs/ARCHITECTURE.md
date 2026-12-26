# Architecture

How Second Brain v2 fits together, what is built, and what is only planned.
Every PR that changes the system updates this file.

**Last updated:** PR 1, repo layout

## Built so far

| Part              | State   | What is there now                                                                                          |
| ----------------- | ------- | ---------------------------------------------------------------------------------------------------------- |
| `apps/web`        | Starter | Next.js app with one placeholder page. No API, no sign-in.                                                 |
| `apps/extension`  | Starter | WXT Chrome extension that builds and shows a placeholder popup. Saves nothing and asks for no permissions. |
| `packages/shared` | Started | Zod schemas for a save's source and status.                                                                |
| `packages/core`   | Empty   | Package only.                                                                                              |
| `supabase`        | Empty   | CLI config only. No projects linked, no migrations.                                                        |
| `eval`            | Empty   | Package only.                                                                                              |
| CI                | Built   | Lint, typecheck, tests and build on each PR.                                                               |

Everything below this line describes the **planned** design unless the table above
says it is built.

## The whole system (planned)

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
  worker --> embed[OpenAI embeddings]
  api -->|hybrid search| db
  api --> embed
  api --> rerank[Voyage re-ranker]
```

### Life of a save

1. The extension, bookmark import or web app calls `POST /api/items`. The URL is
   put in a canonical form, so saving the same page twice finds the first save.
2. The save becomes a row in `items` with status `queued`. **That row is the job**;
   there is no separate queue.
3. The worker claims rows, gets the text, splits it into chunks of about 400
   tokens, embeds them and stores them in `chunks`.
4. The row becomes `ready`. Temporary errors go back to `queued` with a growing
   delay, up to 5 attempts. Permanent errors become `failed`.

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> processing: worker claims it
  processing --> ready: chunks stored
  processing --> queued: temporary error
  processing --> failed: permanent error or 5 attempts
  failed --> queued: retry button
```

### Life of a search

1. Embed the query.
2. One SQL function returns the best keyword matches (`tsvector`) and the best
   vector matches (`pgvector`), each with its rank.
3. TypeScript merges the two lists with reciprocal rank fusion (k = 60).
4. The re-ranker re-scores the top 30.
5. Chunks are grouped so each save appears once. MMR then picks a varied top 10.
6. The best passage is highlighted, and the search is logged.

Each stage can be switched off by a preset. The eval compares the presets, and the
winner becomes the default.

## Where code goes

| Folder            | Holds                                            | May import           |
| ----------------- | ------------------------------------------------ | -------------------- |
| `apps/web`        | UI, API routes, worker route                     | `core`, `shared`     |
| `apps/extension`  | Capture in the browser                           | `shared`             |
| `packages/core`   | Canonicalizer, chunker, search pipeline, metrics | `shared`             |
| `packages/shared` | Types, zod schemas, API client                   | nothing in this repo |
| `eval`            | Queries, labels, eval runner, results            | `core`, `shared`     |
| `supabase`        | Migrations and SQL functions                     | –                    |

`core` exists so the web app and the eval run the same search code. The packages
ship TypeScript source with no build step; Next.js and WXT compile it.

## Decisions

| Decision                                                                | Why                                                                             |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Supabase for database, auth, search, queue and schedule                 | One service, and row-level security covers all data                             |
| `items` rows are the job queue, claimed with `FOR UPDATE SKIP LOCKED`   | No extra service; a crashed job is picked up again when its lease expires       |
| Rank fusion in TypeScript, not SQL                                      | The eval can change settings without a migration                                |
| OpenAI `text-embedding-3-small`, 1536 dimensions                        | Good quality at low cost; sits behind an interface so it can be swapped         |
| Voyage for re-ranking                                                   | Its free allowance covers repeated eval runs                                    |
| Extension signs in with a revocable token                               | Simpler than sharing a login session with an extension; only the hash is stored |
| Only allow-listed emails can sign up in production                      | Strangers can't spend the API budget                                            |
| Saving a page again adds the new note or selection to the existing save | Nothing the user typed is lost                                                  |
| v1 kept as the branch `v1-legacy`                                       | Full rewrite in the same repo without losing the old code                       |

## PR map

| PR  | Delivers                                                  | State     |
| --- | --------------------------------------------------------- | --------- |
| 1   | `v1-legacy` branch, repo layout, CI                       | In review |
| 2   | Supabase projects, first migration, data-isolation tests  | Planned   |
| 3   | Sign-in and protected layout                              | Planned   |
| 4   | URL canonicalizer, items API, list page, notes            | Planned   |
| 5   | Extension tokens and Connect page                         | Planned   |
| 6   | Extension popup, page capture, right-click menu, shortcut | Planned   |
| 7   | Bookmark import                                           | Planned   |
| 8   | Chunker and embeddings                                    | Planned   |
| 9   | Worker, web extraction, retries, Failed tab               | Planned   |
| 10  | X post capture                                            | Planned   |
| 11  | YouTube extraction                                        | Planned   |
| 12  | Hybrid search pipeline and API                            | Planned   |
| 13  | Search page, ⌘K palette, filters, debug panel             | Planned   |
| 14  | Eval metrics, labeling tools, 50 queries                  | Planned   |
| 15  | Re-ranking, MMR, production preset                        | Planned   |
| 16  | Related saves                                             | Planned   |
| 17  | Production deploy, README, demo video                     | Planned   |
