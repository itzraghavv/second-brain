// pnpm eval:add: takes queries you write from memory, before searching for them.
import { evalFiles, QUERY_KINDS } from "./files";
import { addQuery, progress } from "./queries";
import { main } from "./stop";
import { plain, withLines } from "./terminal";

await main(async () => {
  const files = evalFiles();
  console.log(
    "Write queries from memory, before you search for them. Start each with its kind:\n" +
      "  t  topic, with several good answers:    t rag evaluation\n" +
      "  v  vague, in other words than the save: v make my db handle lots of connections\n" +
      "  l  lookup, one save you know you have:  l the article where uber left postgres\n" +
      "Enter alone stops.\n",
  );
  await withLines(async (ask) => {
    for (;;) {
      console.log(progress(files.working.queries.read()));
      const line = (await ask("> "))?.trim();
      if (!line) break;
      const [, letter, text] = /^([a-z])\s+(.+)$/i.exec(line) ?? [];
      const kind = QUERY_KINDS.find((k) => k[0] === letter?.toLowerCase());
      if (kind && text) addQuery(files, plain(text, 500), kind);
      else console.log("Start with t, v or l and a space.");
    }
  });
  console.log("Next: pnpm eval:pool");
});
