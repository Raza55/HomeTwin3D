import type { Translate } from '../types';

/** Error the app raises itself for a person to read: its message is a text key, shown through errorText. */
export class TextError extends Error {
  readonly params?: Record<string, string | number>;
  constructor(key: string, params?: Record<string, string | number>) { super(key); this.params = params; }
}

/** Sentence for an error: own errors in the chosen language, foreign ones keep their message. */
export function errorText(error: unknown, t: Translate, fallback = 'common.failed'): string {
  if (error instanceof TextError) return t(error.message, error.params);
  return error instanceof Error && error.message ? error.message : t(fallback);
}
