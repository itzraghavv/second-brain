// pnpm eval:sample: shows random saves and asks what you would type to find each one.
import { itemName } from "@sb/shared";
import { connect, type Db } from "./env";
import { evalFiles } from "./files";
import { addQuery, progress, setLabel } from "./queries";
import { loadSaves, saveKey } from "./saves";
import { main, Stop } from "./stop";
import { plain, withLines } from "./terminal";

await main(async () => {
  const files = evalFiles();
  const { db, userId } = await connect();

  const labeled = new Set(
    files.working.labels.read().map((label) => label.canonical_url),
  );
  const saves = (await loadSaves(db, userId)).filter(
    (save) => !labeled.has(saveKey(save)),
  );
  if (saves.length === 0) throw new Stop("There are no unlabeled saves left.");

  console.log(
    "\nType the search you would use to find each save, in your own words.\n" +
      "Enter alone skips a save. Ctrl+C stops.",
  );
  await withLines(async (ask) => {
    while (saves.length > 0) {
      const index = Math.floor(Math.random() * saves.length);
      const save = saves.splice(index, 1)[0]!;
      console.log(`\n${plain(itemName(save))}`);
      const about = [save.site, save.note].filter(Boolean).join(" · ");
      if (about) console.log(plain(about));
      console.log(plain(await beginning(db, userId, save.id)));

      const text = await ask("> ");
      if (text === null) break;
      if (!text.trim()) continue;
      const query = addQuery(files, plain(text, 500), "lookup");
      setLabel(files, query.id, saveKey(save), 3);
      console.log(`Saved. ${progress(files.working.queries.read())}`);
    }
  });
});

async function beginning(db: Db, userId: string, id: string): Promise<string> {
  const { data, error } = await db
    .from("chunks")
    .select("text")
    .eq("user_id", userId)
    .eq("item_id", id)
    .order("position")
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data?.text ?? "";
}
