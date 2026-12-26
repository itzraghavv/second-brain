# Second Brain

Save anything in one click, then find it again by describing it.

Version 2 is a full rewrite and is in progress: the repo layout and
database are in place, and no product features are built yet.
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) shows what exists and what comes next.

The first version (Express, MongoDB, React) is on the
[`v1-legacy`](https://github.com/itzraghavv/second-brain/tree/v1-legacy) branch.

## Run it

You need Node 22.13 or newer and pnpm.

```bash
npm install -g pnpm
pnpm install
pnpm dev             # web app on http://localhost:3000
pnpm dev:extension   # opens Chrome with the extension loaded
```

On Windows, if the install fails on long paths, run
`git config --system core.longpaths true` in an administrator terminal.

## Database

The database is hosted on Supabase, so Docker isn't needed. To set up a new project:

1. Create a project named `sb-dev` at [supabase.com/dashboard](https://supabase.com/dashboard)
   in the Mumbai region.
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

## Checks

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

CI runs the same four on every pull request, plus `pnpm test:db` on a fresh database. `pnpm format` formats the code.
