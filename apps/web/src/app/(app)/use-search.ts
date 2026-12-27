"use client";

import {
  ApiClient,
  ApiError,
  type SearchInput,
  type SearchResponse,
} from "@sb/shared";
import { useEffect, useState } from "react";

const api = new ApiClient();

type Answer = { response: SearchResponse } | { error: string };

export interface SearchState {
  /** The latest results. While `pending`, they still belong to the search before. */
  response?: SearchResponse;
  error?: string;
  pending: boolean;
  retry: () => void;
}

/** Searches whenever the input changes, after a pause of `delay` milliseconds. */
export function useSearch(input: SearchInput | null, delay = 0): SearchState {
  const [attempt, setAttempt] = useState(0);
  const [latest, setLatest] = useState<{ key: string; answer: Answer }>();
  const query = input && JSON.stringify(input);
  const key = `${attempt} ${query}`;

  useEffect(() => {
    if (!query) return;
    let current = true;
    const timer = setTimeout(async () => {
      const answer = await ask(JSON.parse(query) as SearchInput);
      // A slow answer must not replace the one to a newer search.
      if (current) setLatest({ key, answer });
    }, delay);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query, key, delay]);

  const retry = () => setAttempt((count) => count + 1);
  if (!query) return { pending: false, retry };
  const pending = latest?.key !== key;
  const answer = latest?.answer;
  if (answer && "response" in answer) {
    return { response: answer.response, pending, retry };
  }
  return { error: pending ? undefined : answer?.error, pending, retry };
}

async function ask(input: SearchInput): Promise<Answer> {
  try {
    return { response: await api.search(input) };
  } catch (error) {
    return {
      error:
        error instanceof ApiError
          ? error.message
          : "Couldn't reach the server. Try again.",
    };
  }
}
