# eval

Measures how well search finds saves. It compares keyword, vector and hybrid search,
re-ranking and varied results on queries whose right answers are known, and writes [results.md](results.md).

## Before you start

`apps/web/.env.local` needs the Supabase values, `GEMINI_API_KEY` or `OPENAI_API_KEY` as in
the app, and `RERANK_API_KEY`
(from [Voyage](https://dashboard.voyageai.com/organization/api-keys)). If the database has
more than one user, also set `EVAL_USER_ID`; the tools list the ids if it is missing. The
saves should have finished processing, because only those can be found.

## Make the test set

The plan is 50 queries: 20 lookup, 15 topic and 15 vague. Stop and go on whenever you like.

| Step | Command             | What you do                                                                                                                            |
| ---- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | `pnpm eval:add`     | Write topic and vague queries from memory, before you search for them                                                                  |
| 2    | `pnpm eval:sample`  | See random saves, and type what you would search to find each. This makes lookup queries, with the save as the answer                  |
| 3    | `pnpm eval:pool`    | Nothing. It runs every way of searching and collects each one's top 10                                                                 |
| 4    | `pnpm eval:label`   | Press 0 to 3 for each result: irrelevant, related, relevant, exactly it. `s` skips, `b` goes back, `o` opens the page, `q` stops       |
| 5    | `pnpm eval:publish` | Say for each query if it may be public. You see the query and its answers' addresses. A query you refuse stays out, with all its pages |
| 6    | `pnpm eval`         | Nothing. It takes a few minutes and writes `results.md`                                                                                |

After adding queries, or a new way of searching, repeat from step 3. You are only asked about
what is new.

A full run sends Voyage about 350 requests of up to 30 passages each, very roughly 5 million
tokens. [200 million are free](https://docs.voyageai.com/docs/pricing). If it stops because
Voyage answered 429, check the [rate limits](https://docs.voyageai.com/docs/rate-limits) of your
account: the normal ones need a payment method.

## Choose what the app uses

Until this is done, the app uses `hybrid`, which nobody has compared with the others.

1. Run `pnpm eval` with all queries labeled. Under the first table it names the highest nDCG@10.
2. Check that the lead is real: W/T/L, and the table by kind of query. If two are about equal,
   take the simpler one, or the faster one by p95. MMR should lower ILS@10 without costing nDCG@10.
3. If a sweep beats the value in use, change it in `packages/core/src/search/config.ts`. These
   are the same 50 queries, so ignore small differences. Then run `pnpm eval` again.
4. Set `DEFAULT_PRESET` in the same file.
5. Write which one and why in `results.md`, under "What the app uses".
6. If it re-ranks, set `RERANK_API_KEY` wherever the app runs. The ⌘K palette
   searches at every pause in the typing, and each of those searches is then a paid call.

## What is committed

| File                           | Holds                                                                        | In git |
| ------------------------------ | ---------------------------------------------------------------------------- | ------ |
| `queries.jsonl`, `qrels.jsonl` | The queries you allowed, and the answers to them                             | Yes    |
| `results.md`                   | The last run, and your notes. It quotes some queries                         | Yes    |
| `private/`                     | All queries and labels. **The only copy: back it up**                        | No     |
| `results/`                     | Every ranking of each run, for looking into one query                        | No     |
| `.cache/`                      | Query vectors and re-ranker scores, so that a second run has the same scores | No     |

Correct a query or label in `private/`, then publish again. The two committed files are
overwritten each time.

## The numbers

| Number      | Says                                                                                                               |
| ----------- | ------------------------------------------------------------------------------------------------------------------ |
| Recall@10   | Which share of the relevant saves (grade 2 or 3) is in the top 10                                                  |
| MRR@10      | How high the first relevant save is: 1 for first place, 1/2 for second, 0 if it isn't there                        |
| nDCG@10     | How close the top 10 is to the best possible order, by grade. The main number                                      |
| ILS@10      | How alike the results are to each other. Lower means more varied. Searches with fewer than two results don't count |
| p50, p95 ms | How long half, and 95%, of the searches took at most, including real calls to the embedding service and Voyage     |
| W/T/L       | On how many queries nDCG@10 was better than, the same as, or worse than keyword search                             |

- A result without a label counts as irrelevant.
- Times are measured from this computer, so they include its distance to the database.
- With 50 queries, a small difference can be chance. Look at W/T/L too.
