import type { Metadata } from "next";
import { Archivo, Gelasio, Reenie_Beanie } from "next/font/google";
import Link from "next/link";
import { Pile } from "./pile";
import styles from "./welcome.module.css";

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
});

const gelasio = Gelasio({ variable: "--font-gelasio", subsets: ["latin"] });

const reenieBeanie = Reenie_Beanie({
  variable: "--font-reenie-beanie",
  subsets: ["latin"],
  weight: "400",
});

const CODE_URL = "https://github.com/itzraghavv/second-brain";

const FACTS = [
  {
    title: "Adding to the pile",
    text: "Press Alt+Shift+S in Chrome. It reads your open tab, so pages behind a login work too.",
  },
  {
    title: "Adding ten years to the pile",
    text: "Import your Chrome bookmarks. Each page is fetched and read.",
  },
  {
    title: "Videos",
    text: "YouTube transcripts are searchable, and a result opens at that second.",
  },
  {
    title: "Things you forgot you had",
    text: "After each save, a popup shows what you saved earlier on the same subject.",
  },
  {
    title: "Who can look through it",
    text: "Only you. The database refuses to show your saves to any other account.",
  },
  {
    title: "Getting it back",
    text: "Press Ctrl+K and type. Results open on the passage that matched, already marked.",
  },
];

export const metadata: Metadata = {
  title: { absolute: "Second Brain: it’s in here somewhere" },
  description:
    "Keeps the full text of every page, post, video and note you save. Describe the bit you half remember, and it pulls out the one you meant.",
};

/** What signed-out visitors see at `/`. `src/proxy.ts` shows it there. */
export default function WelcomePage() {
  return (
    <div
      className={`${styles.page} ${archivo.variable} ${gelasio.variable} ${reenieBeanie.variable}`}
    >
      <header className={styles.header}>
        <b>Second Brain</b>
        <nav aria-label="Main">
          <a href={CODE_URL}>Code</a>
          <Link href="/login">Sign in</Link>
        </nav>
      </header>
      <main>
        <section className={styles.hero}>
          <div>
            <h1>It’s in here somewhere</h1>
            <p className={styles.intro}>
              Second Brain keeps the full text of every page, post, video and
              note you save. Describe the bit you half remember, and it pulls
              out the one you meant.
            </p>
            <div className={styles.actions}>
              <a href={CODE_URL}>Get the code</a>
              <Link href="/login">Sign in</Link>
            </div>
          </div>
          <Pile />
        </section>
        <section className={styles.facts}>
          <h2>Nothing to file, name or sort</h2>
          <dl>
            {FACTS.map(({ title, text }) => (
              <div key={title}>
                <dt>{title}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>
      <footer className={styles.footer}>
        <p>
          The things in the pile are made up. Sign-ups are by invitation for
          now. Made by raghavv.
        </p>
      </footer>
    </div>
  );
}
