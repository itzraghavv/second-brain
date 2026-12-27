# eval

Measures how well search finds saves. It compares keyword, vector and hybrid search on
queries whose right answers are known, and writes [results.md](results.md).

## Before you start

`apps/web/.env.local` needs the Supabase values and `OPENAI_API_KEY`. If the database has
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

## What is committed

| File                           | Holds                                                   | In git |
| ------------------------------ | ------------------------------------------------------- | ------ |
| `queries.jsonl`, `qrels.jsonl` | The queries you allowed, and the answers to them        | Yes    |
| `results.md`                   | The last run, and your notes. It quotes some queries    | Yes    |
| `private/`                     | All queries and labels. **The only copy: back it up**   | No     |
| `results/`                     | Every ranking of each run, for looking into one query   | No     |
| `.cache/`                      | Query vectors, so that a second run has the same scores | No     |

Correct a query or label in `private/`, then publish again. The two committed files are
overwritten each time.

## The numbers

| Number      | Says                                                                                                               |
| ----------- | ------------------------------------------------------------------------------------------------------------------ |
| Recall@10   | Which share of the relevant saves (grade 2 or 3) is in the top 10                                                  |
| MRR@10      | How high the first relevant save is: 1 for first place, 1/2 for second, 0 if it isn't there                        |
| nDCG@10     | How close the top 10 is to the best possible order, by grade. The main number                                      |
| ILS@10      | How alike the results are to each other. Lower means more varied. Searches with fewer than two results don't count |
| p50, p95 ms | How long half, and 95%, of the searches took at most, including real calls to OpenAI                               |
| W/T/L       | On how many queries nDCG@10 was better than, the same as, or worse than keyword search                             |

- A result without a label counts as irrelevant.
- Times are measured from this computer, so they include its distance to the database.
- With 50 queries, a small difference can be chance. Look at W/T/L too.
