# Second Brain

Save anything in one click, then find it again by describing it.

Version 2 is a full rewrite and is in progress: the repo layout and checks are in
place, and no product features are built yet.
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

## Checks

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

CI runs the same four on every pull request. `pnpm format` formats the code.
