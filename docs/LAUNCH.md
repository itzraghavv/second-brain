# Launch

How to put Second Brain online, how to tell that it works, and what to add to the README
afterwards. **Nothing here has been done yet.** Tick a box only once you have seen it work in
production.

## 1. Before you start

- [ ] All pull requests are merged and CI is green on `main`.
- [ ] Your Supabase account has room for one more project. The free plan allows
      [two](https://supabase.com/docs/guides/platform/billing-on-supabase), not counting paused
      ones, so delete any project you don't use.
- [ ] You have a Gemini key, or an OpenAI key with a budget limit. A separate key for production lets you revoke
      one without the other.

## 2. Database

1. Create a project named `sb-prod` at [supabase.com/dashboard](https://supabase.com/dashboard)
   in the Mumbai region.
2. Create the tables. Naming the project here leaves the repo linked to the dev project, so
   a later `pnpm db:push` can't change production by accident:

   ```bash
   pnpm supabase db push --remote=<prod-ref> --dry-run   # shows what it would do
   pnpm supabase db push --remote=<prod-ref>
   ```

3. In the SQL editor, allow yourself to sign up. Use lower case, and the email that your
   GitHub account uses:

   ```sql
   insert into public.allowed_emails (email) values ('you@example.com');
   ```

4. Under **Authentication > Hooks**, turn on **Before User Created** with the Postgres function
   `require_allowed_email`. **Without it, anyone can sign up and use up your embedding budget.**

Don't run `pnpm test:db` against this project: it creates and deletes users.

## 3. Web app

1. [Import the repo in Vercel](https://vercel.com/new). Set **Root Directory** to `apps/web`.
   The region, Mumbai, and the install command come from `apps/web/vercel.json`.
2. Add the environment variables. Tick only **Production**, so that previews of unfinished
   branches can't reach the production data:

   | Name                                   | Value                                                                                               |
   | -------------------------------------- | --------------------------------------------------------------------------------------------------- |
   | `NEXT_PUBLIC_SUPABASE_URL`             | From the API keys page of `sb-prod`                                                                 |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The same page                                                                                       |
   | `SUPABASE_SECRET_KEY`                  | The same page. Skips row-level security, so it goes nowhere else                                    |
   | `GEMINI_API_KEY` or `OPENAI_API_KEY`   | From [Google](https://aistudio.google.com/apikey) or [OpenAI](https://platform.openai.com/api-keys) |
   | `WORKER_SECRET`                        | A new one, not the one you use locally (see below)                                                  |
   | `RERANK_API_KEY`                       | From Voyage. Only if the chosen search re-ranks                                                     |
   | `ENABLE_EXPERIMENTAL_COREPACK`         | `1`, for Production **and** Preview. Makes Vercel use the pnpm version that `package.json` names    |

   ```bash
   node -e "console.log(crypto.randomUUID() + crypto.randomUUID())"
   ```

3. Deploy. Then set **Settings > Build and Deployment > Node.js Version** to 22.x, which is what
   CI tests with, and redeploy.
4. Note the production address, such as `https://<app>.vercel.app`. The longer addresses that
   Vercel makes for each deployment ask for a Vercel login, so they don't work for the extension
   or the worker.

## 4. Connect the two

1. **Sign-in:** in `sb-prod`, under **Authentication > URL Configuration**, set the site URL to
   `https://<app>` and add `https://<app>/**` to the redirect URLs.
2. **GitHub:** create a second [OAuth app](https://github.com/settings/applications/new), because
   each one has a single callback URL. It is `https://<prod-ref>.supabase.co/auth/v1/callback`.
   Put its ID and secret under **Authentication > Sign In / Providers > GitHub**.
3. **Worker:** in the SQL editor, tell the schedule where the app is:

   ```sql
   select vault.create_secret('https://<app>/api/jobs/drain', 'worker_url');
   select vault.create_secret('<WORKER_SECRET>', 'worker_secret');
   ```

4. **Extension:** create `apps/extension/.env.production.local` with

   ```bash
   WXT_APP_URL=https://<app>
   ```

   Only `pnpm --filter extension build` reads it. `pnpm dev:extension` stays on localhost. Build,
   then load `apps/extension/.output/chrome-mv3` as the README describes.

## 5. Check it

```bash
pnpm check:deploy https://<app>
```

This looks from the outside: the landing and sign-in pages open, everything else is closed,
the worker refuses strangers, the database answers and functions run in Mumbai. The rest needs
you.

- [ ] **Saving:** the extension saves a tab, a selection and an X post. Saving the tab again says
      "Already saved on".
- [ ] **Import:** your bookmarks import, and at least 90% become ready (first query below).
- [ ] **Failures:** the "Couldn't read" tab gives reasons, and Try again works.
- [ ] **Search:** filters, marked passages and links to the moment of a video work. The speed is
      published (second query below).
- [ ] **Evaluation:** `pnpm eval` reproduces `eval/results.md` on 50 labeled queries, and that file
      says why the app uses its preset ([how](../eval/README.md)).
- [ ] **Related saves** appear in the popup after a save.
- [ ] **Security:** CI is green on `main`. It runs the data-isolation and token tests, and
      `pnpm check:bundles`, which looks for server secrets in everything a browser can download.
- [ ] **Sign-up is closed:** signing in with an email that isn't on the list is refused.
- [ ] **README:** has everything listed in part 6.

```sql
-- The share of saves with a link that became ready.
select count(*) as saves,
       count(*) filter (where status = 'ready') as ready,
       count(*) filter (where status = 'failed') as failed,
       round(100.0 * count(*) filter (where status = 'ready') / nullif(count(*), 0), 1)
         as ready_percent
  from public.items
 where source <> 'note';

-- Search time on the server, without the way to the browser. Search 50 times or more first.
select config, count(*) as searches,
       percentile_cont(0.5)  within group (order by latency_ms) as p50_ms,
       percentile_cont(0.95) within group (order by latency_ms) as p95_ms
  from public.search_log
 group by config;
```

If saves stay on **Reading the page**, the schedule may not reach the app. This shows the latest answers:
200 is good, 401 means the two worker secrets differ, and no rows means that there was nothing
to do or that `worker_url` or `worker_secret` is missing.

```sql
select created, status_code, left(content, 200) as answer, error_msg
  from net._http_response order by created desc limit 5;
```

A free Supabase project [pauses after about a week](https://supabase.com/kb/faqs/platform/free-project-pausing)
with too little activity. Open the app before you send someone the link.

## 6. Finish the README

Use only numbers from `eval/results.md` and the queries above.

- [ ] Under **Results**: the table, a chart of nDCG@10, the date, and how many saves were searched.
- [ ] Three real queries: one where keywords miss and meaning finds it, one where keywords win or
      both are needed, and one where re-ranking fixes the order. The last part of
      `eval/results.md` and `/search?q=...&debug=1` help to find them.
- [ ] Under **How search works**: the time each stage takes, from `&debug=1` in production.
- [ ] A GIF at the top, the link to the video, and the address of the app.
- [ ] The **Status** paragraph removed, once it is no longer true.

## 7. Demo video

Two minutes at most. Real saves, but look through them first: the list, the bookmarks bar and
open tabs are all visible.

| Time | Show                                                                               | Say                                                                  |
| ---- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| 0:00 | A crowded bookmarks folder                                                         | I save things and can't find them again                              |
| 0:10 | Save a page from the popup. Wait for the related saves                             | One click, and it shows what I saved about this before               |
| 0:30 | Point at an X post and press Alt+Shift+S                                           | Posts and selections too                                             |
| 0:40 | Ctrl+K, a description that shares no important word with the page. Open the result | It finds the page by what I remember about it                        |
| 1:05 | A video result that opens at the right moment                                      | Transcripts are searched as well                                     |
| 1:15 | The same search with `&debug=1`                                                    | Two lists, merged by rank. This one was found only by meaning        |
| 1:30 | The table in `eval/results.md`                                                     | I labeled 50 of my own queries. This is keyword search, this is mine |
| 1:50 | The architecture diagram                                                           | Postgres is the database, the search engine and the job queue        |

If YouTube refuses the transcript in production, leave that shot out.
