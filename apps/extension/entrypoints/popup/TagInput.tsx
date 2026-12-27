import { useId, type KeyboardEvent } from "react";

import { addTags } from "../../lib/tags";

interface Props {
  tags: string[];
  /** The text that isn't a tag yet. */
  typed: string;
  onTags: (tags: string[]) => void;
  onTyped: (typed: string) => void;
}

/** Enter or a comma turns the text into a tag. Backspace in an empty field removes one. */
export function TagInput({ tags, typed, onTags, onTyped }: Props) {
  const id = useId();

  function commit(text: string) {
    onTags(addTags(tags, text));
    onTyped("");
  }

  function handleKey(event: KeyboardEvent) {
    // Enter also picks a word in Japanese, Chinese and other input methods.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && typed.trim()) {
      event.preventDefault();
      commit(typed);
    } else if (event.key === "Backspace" && typed === "") {
      onTags(tags.slice(0, -1));
    }
  }

  return (
    <div className="tag-field">
      <label htmlFor={id}>Tags</label>
      {tags.length > 0 && (
        <ul>
          {tags.map((tag) => (
            <li key={tag}>
              {tag}
              <button
                type="button"
                aria-label={`Remove tag ${tag}`}
                onClick={() => onTags(tags.filter((other) => other !== tag))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        id={id}
        value={typed}
        autoComplete="off"
        placeholder="Add with Enter or a comma"
        onChange={({ target }) =>
          target.value.includes(",")
            ? commit(target.value)
            : onTyped(target.value)
        }
        onKeyDown={handleKey}
      />
    </div>
  );
}
