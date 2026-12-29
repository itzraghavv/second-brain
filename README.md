# Second Brain

A personal search engine for the things I save. Save a page, a post on X or a video in one click,
then find it again by describing what you remember of it.

> **Status:** built, but not launched. It isn't deployed yet, its search quality hasn't been
> measured, and Gemini, OpenAI, Voyage, X and YouTube were only tested through stand-ins. The numbers and a
> demo will be added here once they exist. [docs/LAUNCH.md](docs/LAUNCH.md) lists what is left.

## What it does

- **Saves in one click.** A Chrome extension saves the current page, a selection, a link or an X
  post, and reads the text in your own tab, so pages behind a login work too. Bookmarks can be
  imported.
- **Finds by words and by meaning.** Search with Ctrl+K, or on a page with filters. Each result
  shows the passage that matched, and videos open at the right moment.
- **Brings old saves back.** After each save, the popup shows what you saved earlier on the subject.
- **Measures itself.** `pnpm eval` compares five ways of searching on queries I label by hand.

## How it works

```mermaid
flowchart LR
  ext[Chrome extension] -->|token| api
  web[Web app] -->|session| api
  subgraph next[Next.js]
    api[API]
    worker[Worker]
  end
  api -->|save as queued| db[(Supabase Postgres)]
  cron[pg_cron] -->|every minute| worker
  worker -->|claim a save, store its chunks| db
  worker --> pages[Web pages, X, YouTube]
  worker --> embed[Gemini or OpenAI embeddings]
  api -->|search| db
  api --> embed
  api -.->|if the preset re-ranks| voyage[Voyage re-ranker]
```

- **Postgres does four jobs:** database, keyword search (`tsvector`), vector search (`pgvector`) and
  job queue. A save is its own job, claimed with `FOR UPDATE SKIP LOCKED`.
- **The worker can crash at any point.** Its claims expire, each claim has its own ID so that a slow
  worker can't overwrite a newer one, and temporary errors are retried with growing pauses.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains each part and the reasons behind the decisions.
[docs/DESIGN.md](docs/DESIGN.md) has the design rules for the landing page.

### How search works

```mermaid
flowchart LR
  q[Query] --> embed[Embed]
  q --> kw[50 best by words]
  embed --> vec[50 best by meaning]
  kw --> rrf[Merge by rank, k = 60]
  vec --> rrf
  rrf --> rerank[Re-rank the top 30] --> group[One result per save] --> mmr[Vary the results] --> top[Top 10 with passages]
```

Re-ranking and varying are optional stages. A preset says which stages run, and the eval compares
the presets. The app uses `hybrid`, without those two, until the eval shows what is best.

## Results

There are none yet: the 50 queries still have to be written and labeled. `pnpm eval` will then write
[eval/results.md](eval/results.md) with recall@10, MRR@10, nDCG@10 and the p50 and p95 search times
of all five presets. It is a small test set over one person's saves, so the results will say what
suits this collection, not how search does in general. [eval/README.md](eval/README.md) describes
the method.

## Security and privacy

- **Each user's data is separate.** Row-level security covers every table, and tests check that one
  user can't reach another's data, in the database or through the API.
- **The extension has its own token,** which can be revoked. The database keeps only its hash.
- **The worker only fetches public addresses,** checked at the moment of connecting and again on
  every redirect.
- **Server keys stay on the server.** CI looks for them in everything a browser can download.
- **Only listed emails can sign up,** once the hook under [Sign-in](#sign-in) is on.
- **Your saved text goes to Google or OpenAI**, whichever key you set, to be embedded, and so do
  your searches. Google may use what it gets on its free plan to improve its products. With re-ranking, the
  best passages also go to Voyage. That includes text from pages you are signed in to, so save those
  only on purpose.

## Run it

You need Node 22.13 or newer and pnpm. It works without Docker.

```bash
npm install -g pnpm
pnpm install
```

On Windows, if the install fails on long paths, run
`git config --system core.longpaths true` in an administrator terminal.

Set up the [database](#database) and [sign-in](#sign-in), then the [worker](#worker). Then run:

```bash
pnpm dev             # web app on http://localhost:3000
pnpm worker:dev      # processes imports and retries, next to pnpm dev
pnpm dev:extension   # opens Chrome with the extension loaded
```

To put it online, follow [docs/LAUNCH.md](docs/LAUNCH.md).

### Database

The database is hosted on Supabase. To set up a project for development:

1. Create a project named `sb-dev` at [supabase.com/dashboard](https://supabase.com/dashboard)
   in the region closest to you.
2. Connect the repo to it and create the tables:

   ```bash
   pnpm supabase login
   pnpm supabase link --project-ref <project-ref>
   pnpm db:push
   ```

3. Copy `apps/web/.env.example` to `apps/web/.env.local` and fill in the three
   Supabase values from the project's API keys page.
4. Run `pnpm test:db`. It checks the schema and that users can't reach each other's
   data.

To change the schema, run `pnpm supabase migration new <name>`, write the SQL, then
run `pnpm db:push` and `pnpm db:types`. Don't edit tables in the dashboard.

### Sign-in

In the Supabase dashboard, for each project:

1. **Authentication > URL Configuration:** set the site URL to the app's address and add
   `<address>/**` to the redirect URLs. For development that is `http://localhost:3000`.
2. **Authentication > Sign In / Providers > GitHub:** turn it on with the ID and secret of a
   [GitHub OAuth app](https://github.com/settings/applications/new) whose callback URL is
   `https://<project-ref>.supabase.co/auth/v1/callback`. Magic links work without this.
3. **Production only:** add your email to the `allowed_emails` table in lower case, then
   turn on **Authentication > Hooks > Before User Created** with the Postgres function
   `require_allowed_email`. Without the hook, anyone can sign up.

Supabase's built-in email service sends two messages an hour, and only to members of your
Supabase organization. Use GitHub, or set up your own SMTP server, for anything more.

### Worker

A background worker reads each save and prepares it for search. Until it has, the save shows
as **Reading the page**. Set two values in `apps/web/.env.local`:

- `GEMINI_API_KEY`: a free key from [Google AI Studio](https://aistudio.google.com/apikey). Or
  `OPENAI_API_KEY`: a key from [OpenAI](https://platform.openai.com/api-keys), which needs prepaid
  credit.
- `WORKER_SECRET`: any long random text. This prints one:
  `node -e "console.log(crypto.randomUUID() + crypto.randomUUID())"`

New saves are processed right away. Everything else, such as imported bookmarks and retries,
waits for `pnpm worker:dev`. A deployed app doesn't need that: the database wakes the worker
every minute.

Google doesn't publish the limits of its free plan; you can see yours in AI Studio. Users report
about 100 texts a minute and 1,000 a day, where a long page is several texts and each search is
one. When they are used up, saves wait and searches look for words only.

Texts embedded by one service can't be compared with those of the other. After switching, run this
in the Supabase SQL editor to process every save again:

```sql
update items set status = 'queued', attempts = 0, next_attempt_at = now(), locked_until = null
where status = 'ready';
```

YouTube videos are searched by what is said in them. YouTube has no official way to read
transcripts and sometimes refuses, above all to servers. Those videos are searched by title and
description instead, and the list says so. **Try again** next to one asks YouTube again.

Saves that couldn't be read are under **Couldn't read** in the list, with the reason and a **Try
again** button.

## Use it

### Extension

`pnpm dev:extension` opens a separate Chrome with the extension loaded. To use it in your
own Chrome instead:

1. Run `pnpm --filter extension build`.
2. Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and
   pick `apps/extension/.output/chrome-mv3`.
3. Click the extension's icon, then **Connect**. If that doesn't work, create a token in the
   web app under **Settings > Connect with a token instead** and paste it into the extension's
   options. Settings shows whether the extension in your browser is connected.

Save from the icon, the right-click menu, or with Alt+Shift+S. If the shortcut does
nothing, another extension may already use it: set one at `chrome://extensions/shortcuts`.

On X, right-click a post and choose **Save this post**, or point at it and press Alt+Shift+S.
After updating the extension, reload it at `chrome://extensions`.

A build talks to one web app, `http://localhost:3000` by default. For another, set
`WXT_APP_URL` in `apps/extension/.env.production.local` and build again.

### Import bookmarks

- **From a file:** export your bookmarks from the browser, then open `/import` in the web app.
  It is also linked from Settings.
- **From Chrome:** open the extension's options and choose **Import bookmarks**. The Chrome
  that `pnpm dev:extension` opens has none of yours, so load the extension in your own.

You can import again at any time: pages you already saved are left as they are.

### Search

Press Ctrl+K (⌘K on a Mac) on any page, or open `/search` to filter by source, tag, date and
whether you opened a save before. Search by meaning needs a Gemini or OpenAI key; without
one, only exact words are found.

Add `&debug=1` to the address of a search to see where each result ranked in the keyword and
the vector list, and how long each stage took.

Add `&preset=hybrid_rerank` to have [Voyage](https://dashboard.voyageai.com/organization/api-keys)
re-rank the results, or `&preset=hybrid_rerank_mmr` to also vary them. Both need `RERANK_API_KEY`.

## Checks

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm check:bundles   # after a build: no server secret in anything a browser can download
```

CI runs these on every pull request, plus `pnpm test:db` on a fresh database. `pnpm format`
formats the code.

## Version 1

The first version (Express, MongoDB, React) is on the
[`v1-legacy`](https://github.com/itzraghavv/second-brain/tree/v1-legacy) branch. It stored only a
link and a typed title, which left search nothing to work with. Version 2 is a full rewrite.
