import { useEffect, useState, type FormEvent } from "react";
import { APP_URL } from "../../lib/app-url";
import {
  connection,
  connectWithToken,
  disconnect,
  openConnectPage,
  type Connection,
} from "../../lib/connection";
import { ImportBookmarks } from "./ImportBookmarks";

export default function App() {
  // Undefined until it has been read.
  const [current, setCurrent] = useState<Connection | null>();

  useEffect(() => {
    void connection.getValue().then(setCurrent);
    return connection.watch(setCurrent);
  }, []);

  if (current === undefined) return null;
  return (
    <main>
      <h1>Second Brain</h1>
      {current?.status === "connected" ? (
        <>
          <Connected />
          <ImportBookmarks />
        </>
      ) : (
        <NotConnected refused={current?.status === "refused"} />
      )}
    </main>
  );
}

function Connected() {
  return (
    <section>
      <p>
        Connected to <a href={APP_URL}>{new URL(APP_URL).host}</a>.
      </p>
      <button type="button" onClick={() => void disconnect()}>
        Disconnect
      </button>
      <p className="muted">
        This only signs out the extension. To stop its token from working,
        revoke it in <a href={`${APP_URL}/settings`}>Settings</a>.
      </p>
    </section>
  );
}

function NotConnected({ refused }: { refused: boolean }) {
  const [failure, setFailure] = useState<string>();
  const [checking, setChecking] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = String(new FormData(event.currentTarget).get("token") ?? "");
    setFailure(undefined);
    setChecking(true);
    try {
      await connectWithToken(token);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
      setChecking(false);
    }
  }

  return (
    <section>
      <p>
        {refused
          ? "Your token no longer works. Connect again to keep saving."
          : "Connect the extension to your account to start saving."}
      </p>
      <button
        type="button"
        className="primary"
        onClick={() => void openConnectPage()}
      >
        {refused ? "Reconnect" : "Connect"}
      </button>
      <details>
        <summary>Use a token instead</summary>
        <form onSubmit={(event) => void submit(event)}>
          <label htmlFor="token">
            Token from <a href={`${APP_URL}/settings`}>Settings</a>
          </label>
          <input
            id="token"
            name="token"
            type="password"
            autoComplete="off"
            required
            aria-invalid={failure !== undefined}
            aria-describedby={failure ? "token-error" : undefined}
          />
          {failure && (
            <p id="token-error" role="alert" className="error">
              {failure}
            </p>
          )}
          <button type="submit" disabled={checking}>
            {checking ? "Checking…" : "Use this token"}
          </button>
        </form>
      </details>
    </section>
  );
}
