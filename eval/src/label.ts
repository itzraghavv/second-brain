// pnpm eval:label: asks how well each pooled result answers its query.
import { evalFiles } from "./files";
import { labelPool } from "./labeling";
import { main } from "./stop";
import { openInBrowser, withKeys } from "./terminal";

await main(() =>
  withKeys((readKey) =>
    labelPool(evalFiles(), {
      readKey,
      print: console.log,
      open: openInBrowser,
    }),
  ),
);
