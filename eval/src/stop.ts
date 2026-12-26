/** Ends a tool with a message for the user instead of a stack trace. */
export class Stop extends Error {}

/** Runs a tool. */
export async function main(run: () => Promise<void>) {
  try {
    await run();
  } catch (error) {
    console.error(error instanceof Stop ? error.message : error);
    process.exitCode = 1;
  }
}
