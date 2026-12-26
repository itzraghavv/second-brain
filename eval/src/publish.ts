// pnpm eval:publish: asks which queries may be public, and writes those to the committed files.
import { evalFiles } from "./files";
import { reviewQueries } from "./publishing";
import { main } from "./stop";
import { withKeys } from "./terminal";

await main(() =>
  withKeys((readKey) => reviewQueries(evalFiles(), readKey, console.log)),
);
