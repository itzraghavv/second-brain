import type { SaveItemResult } from "@sb/shared";
import { useEffect, useState } from "react";

import { APP_URL } from "../../lib/app-url";
import { clearBadge } from "../../lib/badge";
import { connection, openConnectPage } from "../../lib/connection";
import { readPage, type Page } from "../../lib/page";
import { alreadySaved } from "../../lib/save";
import { RelatedSaves } from "./RelatedSaves.tsx";
import { SaveForm } from "./SaveForm.tsx";

type View =
  | { name: "loading" }
  | { name: "unsavable" }
  | { name: "connect"; again: boolean }
  | { name: "form"; page: Page }
  | { name: "saved"; result: SaveItemResult; added: boolean };

export default function App() {
  const [view, setView] = useState<View>({ name: "loading" });

  useEffect(() => {
    void firstView().then(setView);
  }, []);

  return (
    <main>
      <h1>Second Brain</h1>
      {view.name === "loading" && <p className="muted">Reading the page…</p>}
      {view.name === "unsavable" && (
        <p>This page can’t be saved. Open a web page and try again.</p>
      )}
      {view.name === "connect" && <Connect again={view.again} />}
      {view.name === "form" && (
        <SaveForm
          page={view.page}
          onSaved={(result, added) => setView({ name: "saved", result, added })}
          onDisconnected={() => setView({ name: "connect", again: true })}
        />
      )}
      {view.name === "saved" && (
        <Saved result={view.result} added={view.added} />
      )}
    </main>
  );
}

async function firstView(): Promise<View> {
  const current = await connection.getValue();
  if (current?.status !== "connected") {
    return { name: "connect", again: current?.status === "refused" };
  }
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id !== undefined) void clearBadge(tab.id);
  const page = tab ? await readPage(tab) : null;
  return page ? { name: "form", page } : { name: "unsavable" };
}

function Connect({ again }: { again: boolean }) {
  return (
    <>
      <p>
        {again
          ? "Second Brain no longer accepts this extension’s access. Reconnect to keep saving."
          : "Connect to your Second Brain to save pages from here."}
      </p>
      <button
        type="button"
        className="primary"
        onClick={() => void openConnectPage()}
      >
        {again ? "Reconnect" : "Connect"}
      </button>
      <button
        type="button"
        className="quiet"
        onClick={() => void browser.runtime.openOptionsPage()}
      >
        Use a token instead
      </button>
    </>
  );
}

function Saved({ result, added }: { result: SaveItemResult; added: boolean }) {
  const earlier = alreadySaved(result);
  return (
    <>
      <div role="status">
        <p className="outcome">{earlier ?? "Saved"}</p>
        <p className="muted clamp">{result.item.title ?? result.item.url}</p>
        {earlier && added && (
          <p className="muted">What you added is on that save now.</p>
        )}
      </div>
      <RelatedSaves item={result.item} />
      <a
        href={`${APP_URL}/items/${result.item.id}`}
        target="_blank"
        rel="noreferrer"
      >
        See this save
      </a>
    </>
  );
}
