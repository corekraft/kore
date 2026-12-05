import { ProofError } from "./error.js";
import type { ScalarNode, YamlNode } from "./yaml-tree.js";

export interface Parsed<T extends YamlNode> {
  node: T;
  end: number;
}

export const UNREAD = new Map<string, string>([
  ["&", "an anchor"],
  ["*", "an alias"],
  ["!", "a tag"],
  ["%", "a directive"],
  ["@", "a reserved indicator"],
  ["`", "a reserved indicator"],
]);

export const FLOW_INDICATORS = ",[]{}";

export function isInline(ch: string): boolean {
  return ch === " " || ch === "\t";
}

export function isBlank(ch: string): boolean {
  return ch === "" || isInline(ch) || ch === "\n" || ch === "\r";
}

export function unquote(raw: string): string {
  if (raw.startsWith('"')) {
    return raw.slice(1, -1).replace(/\\(["\\])/g, "$1");
  }
  if (raw.startsWith("'")) {
    return raw.slice(1, -1).replace(/''/g, "'");
  }
  return raw.trim();
}

export class Scanner {
  protected readonly text: string;

  constructor(text: string) {
    this.text = text;
  }

  protected fail(at: number, what: string): never {
    const line = this.text.slice(0, at).split("\n").length;
    throw new ProofError(
      `line ${line} ${what}, counted within this object, which the rehearsal cannot compare. Nothing was recorded. Rewrite that value in the chart template as plain block or flow YAML, or extend the reader in tools/harness/src/proof, then rerun the rehearsal.`,
    );
  }

  protected charAt(at: number): string {
    return this.text.charAt(at);
  }

  protected lineStart(at: number): number {
    return at === 0 ? 0 : this.text.lastIndexOf("\n", at - 1) + 1;
  }

  protected lineEnd(at: number): number {
    const found = this.text.indexOf("\n", at);
    return found === -1 ? this.text.length : found;
  }

  protected nextLine(at: number): number {
    const end = this.lineEnd(at);
    return end >= this.text.length ? this.text.length : end + 1;
  }

  protected column(at: number): number {
    return at - this.lineStart(at);
  }

  protected skipInline(at: number): number {
    let i = at;
    while (isInline(this.charAt(i))) {
      i++;
    }
    return i;
  }

  protected skipTrivia(from: number): number {
    let line = from;
    while (line < this.text.length) {
      const end = this.lineEnd(line);
      const first = this.skipInline(line);
      if (first < end && this.charAt(first) !== "#") {
        return first;
      }
      line = this.nextLine(line);
    }
    return this.text.length;
  }

  protected markerAt(at: number): boolean {
    if (at >= this.text.length || this.column(at) !== 0) {
      return false;
    }
    const word = this.text.slice(at, at + 3);
    return (word === "---" || word === "...") && isBlank(this.charAt(at + 3));
  }

  protected isSeqItem(at: number): boolean {
    return this.charAt(at) === "-" && isBlank(this.charAt(at + 1));
  }

  protected emptyAt(at: number): Parsed<ScalarNode> {
    return this.scalarBetween(at, at);
  }

  protected scalarBetween(start: number, end: number): Parsed<ScalarNode> {
    return {
      node: {
        kind: "scalar",
        raw: this.text.slice(start, end),
        span: { start, end },
      },
      end,
    };
  }

  protected quotedEnd(at: number): number {
    const quote = this.charAt(at);
    let i = at + 1;
    while (i < this.text.length) {
      const ch = this.charAt(i);
      if (quote === '"' && ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === quote) {
        if (quote === "'" && this.charAt(i + 1) === "'") {
          i += 2;
          continue;
        }
        return i + 1;
      }
      i++;
    }
    this.fail(at, "has a quoted scalar with no closing quote");
  }

  protected plainEndOnLine(from: number): number {
    const limit = this.lineEnd(from);
    let i = from;
    while (i < limit) {
      if (this.charAt(i) === "#" && i > from && isInline(this.charAt(i - 1))) {
        break;
      }
      i++;
    }
    let end = i;
    while (end > from && isBlank(this.charAt(end - 1))) {
      end--;
    }
    return end;
  }
}
