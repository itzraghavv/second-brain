# Second Brain v2

- Read `docs/ARCHITECTURE.md` before changing code. Every PR that adds, removes
  or changes a part of the system updates it in the same PR, including the
  "Built so far" table and the PR map.
- Read `docs/DESIGN.md` before changing the landing page or making another public page.
  It has the design rules and the owner's decisions. Update it when the design changes.
- Work follows the 17 draft PRs in that file. Each PR description names its
  requirement IDs and its "Done when" test.
- Checks: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, then `pnpm check:bundles`.
- Development happens on Windows without Docker. Keep scripts cross-platform and
  use the hosted Supabase dev project, not the local stack.
- Change the database only through files in `supabase/migrations`.
- Never credit an AI tool in contributions. Commits use the repo owner's name and
  email, as in the existing history, for both author and committer. Leave out
  co-author, session and "Generated with" lines in commits, PR descriptions and
  comments, and don't put a tool's name in new branch names.
