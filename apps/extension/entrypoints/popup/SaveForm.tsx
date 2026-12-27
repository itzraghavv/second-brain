import { MAX_LENGTH, type SaveItemResult } from "@sb/shared";
import { useState, type FormEvent, type KeyboardEvent } from "react";

import { toSaveInput, type Page } from "../../lib/page";
import { requestSave } from "../../lib/save";
import { addTags } from "../../lib/tags";
import { TagInput } from "./TagInput.tsx";

interface Props {
  page: Page;
  /** `added` is true if there was a note, a tag or a selection. */
  onSaved: (result: SaveItemResult, added: boolean) => void;
  onDisconnected: () => void;
}

export function SaveForm({ page, onSaved, onDisconnected }: Props) {
  const [title, setTitle] = useState(page.title);
  const [note, setNote] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [typedTag, setTypedTag] = useState("");
  const [selection, setSelection] = useState(page.selection.trim());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");

    const typed = { note, tags: addTags(tags, typedTag) };
    const outcome = await requestSave(
      toSaveInput(
        { ...page, title: title.trim() || page.title, selection },
        typed,
      ),
    );
    setSaving(false);
    if (outcome.kind === "saved") {
      const added = Boolean(note.trim() || typed.tags.length || selection);
      onSaved(outcome.result, added);
    } else if (outcome.kind === "disconnected") {
      onDisconnected();
    } else {
      setError(outcome.message);
    }
  }

  function submitWithKeys(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)}>
      <label>
        Title
        <input
          value={title}
          maxLength={MAX_LENGTH.title}
          autoComplete="off"
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      {selection && (
        <div className="selection">
          <blockquote className="clamp">{selection}</blockquote>
          <button
            type="button"
            className="quiet"
            onClick={() => setSelection("")}
          >
            Leave out the selected text
          </button>
        </div>
      )}
      <label>
        Note
        <textarea
          autoFocus
          rows={3}
          value={note}
          maxLength={MAX_LENGTH.note}
          placeholder="Why it matters"
          onChange={(event) => setNote(event.target.value)}
          onKeyDown={submitWithKeys}
        />
      </label>
      <TagInput
        tags={tags}
        typed={typedTag}
        onTags={setTags}
        onTyped={setTypedTag}
      />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button type="submit" className="primary" disabled={saving}>
        {saving ? "Saving…" : "Save"}
      </button>
    </form>
  );
}
