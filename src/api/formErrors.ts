'use client';

import { useState } from 'react';
import { ApiError, invalidFields, isApiError } from './client';
import type { ContentMap } from './queries';
import type { Translator } from './translator';

/*
 * How every form says a save went wrong (one pattern, see SuppliersTab):
 *   - before saving, the form checks what was typed and says what's wrong under each box;
 *   - the API refusing it anyway (400 invalid_request) says "Some details are not right…",
 *     and a form whose boxes match the request's fields marks the refused ones (useRefusedFields);
 *   - no answer at all says to check the connection;
 *   - anything else keeps the form's own words (a conflict it knows, or "Could not save").
 */

type CommonText = Translator<ContentMap['common']>;

/**
 * The words for a failed save. `fallback` is the form's own (already translated); `marked`: the
 * form marks the refused boxes (useRefusedFields), so the words point at them.
 */
export function failedMessage(
  t: CommonText,
  error: unknown,
  fallback: string,
  marked = false,
): string {
  if (isApiError(error, 'invalid_request')) {
    return t(marked ? 'field.errors.marked' : 'field.errors.invalid');
  }
  if (error instanceof ApiError && error.status === 0) return t('error.requestFailed');
  return fallback;
}

/**
 * The request fields the API refused on the last save ("phone", "items.0.price"), for a form that
 * marks its boxes in red. `take(error)` on failure; `clear(path)` when that box is edited;
 * `has(path)` also matches a refused field inside it ("items" for "items.0.price").
 */
export function useRefusedFields() {
  const [refused, setRefused] = useState<readonly string[]>([]);
  return {
    refused,
    has: (path: string) => refused.some((p) => p === path || p.startsWith(`${path}.`)),
    take: (error: unknown) => {
      const fields = invalidFields(error);
      setRefused(fields);
      return fields;
    },
    clear: (path: string) =>
      setRefused((r) =>
        r.some((p) => p === path || p.startsWith(`${path}.`))
          ? r.filter((p) => p !== path && !p.startsWith(`${path}.`))
          : r,
      ),
    reset: () => setRefused([]),
  };
}
