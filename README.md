# Second Brain

Save anything in one click, then find it again by describing it.

Version 2 is a full rewrite and is in progress: you can sign in, save
links and notes, save pages from the Chrome extension, import your bookmarks, and list
them. Search is not built yet.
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

## Extension

`pnpm dev:extension` opens a separate Chrome with the extension loaded. To use it in your
own Chrome instead:

1. Run `pnpm --filter extension build`.
2. Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and
   pick `apps/extension/.output/chrome-mv3`.
3. Click the extension's icon, then **Connect**.

Save from the icon, the right-click menu, or with Alt+Shift+S. If the shortcut does
nothing, another extension may already use it: set one at `chrome://extensions/shortcuts`.

## Import bookmarks

- **From a file:** export your bookmarks from the browser, then open `/import` in the web app.
  It is also linked from Settings.
- **From Chrome:** open the extension's options and choose **Import bookmarks**. The Chrome
  that `pnpm dev:extension` opens has none of yours, so load the extension in your own.

You can import again at any time: pages you already saved are left as they are.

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

## Sign-in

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

## Extension

`pnpm dev:extension` opens a separate Chrome with the extension loaded. To use your own
Chrome, run `pnpm --filter extension build`, open `chrome://extensions`, turn on Developer
mode, choose **Load unpacked** and pick `apps/extension/.output/chrome-mv3`.

To connect it, start the web app, open the extension's options and choose **Connect**. If
that doesn't work, create a token under **Settings** in the web app and paste it into the
options.

A build talks to one web app, `http://localhost:3000` by default. For another, set
`WXT_APP_URL` in `apps/extension/.env.local` and build again.

## Checks

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

CI runs the same four on every pull request, plus `pnpm test:db` on a fresh database. `pnpm format` formats the code.
