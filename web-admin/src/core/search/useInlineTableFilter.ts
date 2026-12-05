"use client";

import {
  createElement,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es");
}

export function useInlineTableFilter<T>(
  rows: readonly T[],
  getSearchText: (row: T) => string,
) {
  const [query, setQuery] = useState("");

  const filteredRows = useMemo(() => {
    const terms = normalizeSearchText(query).trim().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return rows;
    return rows.filter((row) => {
      const searchableText = normalizeSearchText(getSearchText(row));
      return terms.every((term) => searchableText.includes(term));
    });
  }, [getSearchText, query, rows]);

  return { query, setQuery, filteredRows };
}

export function highlightInline(text: string, query: string): ReactNode {
  const terms = [...new Set(normalizeSearchText(query).trim().split(/\s+/).filter(Boolean))];
  if (terms.length === 0) return text;

  const normalizedText = normalizeSearchText(text);
  const originalRanges: Array<{ start: number; end: number }> = [];
  let originalOffset = 0;
  for (const character of text) {
    const normalizedCharacter = normalizeSearchText(character);
    for (let index = 0; index < normalizedCharacter.length; index += 1) {
      originalRanges.push({
        start: originalOffset,
        end: originalOffset + character.length,
      });
    }
    originalOffset += character.length;
  }

  const matches: Array<{ start: number; end: number }> = [];
  for (const term of terms) {
    let offset = 0;
    while (offset < normalizedText.length) {
      const index = normalizedText.indexOf(term, offset);
      if (index < 0) break;
      const firstRange = originalRanges[index];
      const lastRange = originalRanges[index + term.length - 1];
      if (firstRange && lastRange) {
        matches.push({ start: firstRange.start, end: lastRange.end });
      }
      offset = index + term.length;
    }
  }

  matches.sort((left, right) => left.start - right.start || right.end - left.end);
  const merged: Array<{ start: number; end: number }> = [];
  for (const match of matches) {
    const previous = merged.at(-1);
    if (previous && match.start <= previous.end) {
      previous.end = Math.max(previous.end, match.end);
    } else {
      merged.push({ ...match });
    }
  }

  const fragments: ReactNode[] = [];
  let cursor = 0;
  for (const match of merged) {
    if (match.start > cursor) {
      fragments.push(text.slice(cursor, match.start));
    }
    fragments.push(
      createElement(
        "mark",
        {
          className: "search-highlight",
          key: `${match.start}-${match.end}`,
        },
        text.slice(match.start, match.end),
      ),
    );
    cursor = match.end;
  }
  if (cursor < text.length) fragments.push(text.slice(cursor));
  return fragments.length > 0 ? fragments : text;
}
