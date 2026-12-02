import type { Span } from "./intervals.js";

export type { Span };

export interface Scope {
  since: string | null;
  until: string | null;
  ideas: string[] | null;
}

export interface ScopeOptions {
  since?: Date;
  until?: Date;
  ideas?: string[];
  splitAt?: Date;
}

const byNumber = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true });

export function scopeOf({ since, until, ideas }: ScopeOptions): Scope {
  return {
    since: since?.toISOString() ?? null,
    until: until?.toISOString() ?? null,
    ideas: ideas === undefined ? null : [...new Set(ideas)].sort(byNumber),
  };
}

export const windowOf = ({ since, until }: ScopeOptions): Span => [
  since?.getTime() ?? -Infinity,
  until?.getTime() ?? Infinity,
];

export const clipMs = (window: Span, from: number, to: number): number =>
  Math.max(0, Math.min(to, window[1]) - Math.max(from, window[0]));

export const inWindow = (window: Span, at: number): boolean =>
  at >= window[0] && at < window[1];
