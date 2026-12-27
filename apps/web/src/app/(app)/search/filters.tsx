"use client";

import type { SourceType } from "@sb/shared";
import { type FormEvent, type ReactNode, useState } from "react";
import {
  hasFilters,
  NO_FILTERS,
  normalizeTag,
  type SearchQuery,
} from "@/lib/search-query";

const SOURCES: { value: SourceType; label: string }[] = [
  { value: "web", label: "Web" },
  { value: "x", label: "X" },
  { value: "youtube", label: "YouTube" },
  { value: "note", label: "Notes" },
];

const OPENED = [
  { value: true, label: "Opened" },
  { value: false, label: "Not opened" },
];

export function Filters({
  query,
  allTags,
  onChange,
}: {
  query: SearchQuery;
  /** Suggested while typing. */
  allTags: string[];
  onChange: (changes: Partial<SearchQuery>) => void;
}) {
  const { sources, tags, opened } = query;

  return (
    <div
      role="group"
      aria-label="Filters"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm"
    >
      <div className="flex flex-wrap gap-1.5">
        {SOURCES.map(({ value, label }) => (
          <Toggle
            key={value}
            on={sources.includes(value)}
            onClick={() => onChange({ sources: toggle(sources, value) })}
          >
            {label}
          </Toggle>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {OPENED.map(({ value, label }) => (
          <Toggle
            key={label}
            on={opened === value}
            onClick={() =>
              onChange({ opened: opened === value ? undefined : value })
            }
          >
            {label}
          </Toggle>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Day
          label="From"
          value={query.from}
          onChange={(from) => onChange({ from })}
        />
        <Day label="To" value={query.to} onChange={(to) => onChange({ to })} />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <TagInput
          suggestions={allTags.filter((tag) => !tags.includes(tag))}
          onAdd={(tag) => {
            if (!tags.includes(tag)) onChange({ tags: [...tags, tag] });
          }}
        />
        {tags.map((tag) => (
          <button
            key={tag}
            type="button"
            aria-label={`Remove the tag ${tag}`}
            onClick={() => onChange({ tags: toggle(tags, tag) })}
            className="chip"
          >
            #{tag} <span aria-hidden>×</span>
          </button>
        ))}
      </div>
      {hasFilters(query) && (
        <button
          type="button"
          onClick={() => onChange(NO_FILTERS)}
          className="cursor-pointer underline underline-offset-4"
        >
          Clear filters
        </button>
      )}
    </div>
  );
}

function Toggle({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className="chip">
      {children}
    </button>
  );
}

function Day({
  label,
  value = "",
  onChange,
}: {
  label: string;
  value?: string;
  onChange: (day: string | undefined) => void;
}) {
  const [typed, setTyped] = useState(value);
  const [previous, setPrevious] = useState(value);
  if (value !== previous) {
    setPrevious(value);
    setTyped(value);
  }

  return (
    <label className="text-muted flex items-center gap-1.5">
      {label}
      <input
        type="date"
        value={typed}
        onChange={(event) => {
          const day = event.target.value;
          setTyped(day);
          // While a year is typed, the browser reports 0002, then 0020, then 0202.
          if (!day.startsWith("0")) onChange(day || undefined);
        }}
        className="field text-foreground min-h-8 w-auto py-0.5 text-sm"
      />
    </label>
  );
}

function TagInput({
  suggestions,
  onAdd,
}: {
  suggestions: string[];
  onAdd: (tag: string) => void;
}) {
  const [text, setText] = useState("");

  function add(value: string) {
    const tag = normalizeTag(value);
    if (tag) onAdd(tag);
    setText("");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    add(text);
  }

  return (
    <form onSubmit={submit}>
      <input
        aria-label="Filter by tag"
        placeholder="Add a tag"
        list="all-tags"
        autoComplete="off"
        maxLength={50}
        value={text}
        onChange={(event) => {
          const { value } = event.target;
          // Picking a suggestion is enough. Typing one needs Enter, as it may go on.
          const { inputType } = event.nativeEvent as InputEvent;
          if (!inputType || inputType === "insertReplacementText") add(value);
          else setText(value);
        }}
        className="field min-h-8 w-32 py-0.5 text-sm"
      />
      <datalist id="all-tags">
        {suggestions.map((tag) => (
          <option key={tag} value={tag} />
        ))}
      </datalist>
    </form>
  );
}

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value)
    ? list.filter((other) => other !== value)
    : [...list, value];
}
