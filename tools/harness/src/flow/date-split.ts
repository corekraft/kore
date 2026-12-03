import type { Span } from "./scope.js";

export interface SplitSpan {
  before: Span;
  after: Span;
}

export interface SplitFigures<T> {
  at: string;
  before: T;
  after: T;
}

export function splitSpanAt(span: Span, at: Date): SplitSpan {
  const [from, to] = span;
  const cut = Math.min(Math.max(at.getTime(), from), to);
  return { before: [from, cut], after: [cut, to] };
}

export function splitFiguresAt<T>(
  span: Span,
  at: Date,
  figures: (side: Span) => T,
): SplitFigures<T> {
  const { before, after } = splitSpanAt(span, at);
  return {
    at: at.toISOString(),
    before: figures(before),
    after: figures(after),
  };
}
