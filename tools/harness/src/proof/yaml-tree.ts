import { FlowScanner } from "./yaml-flow-support.js";
import {
  FLOW_INDICATORS,
  isBlank,
  isInline,
  type Parsed,
  unquote,
  UNREAD,
} from "./yaml-scan-support.js";

export interface Span {
  start: number;
  end: number;
}

export interface ScalarNode {
  kind: "scalar";
  raw: string;
  span: Span;
}

export interface MapEntry {
  key: string;
  value: YamlNode;
}

export interface MapNode {
  kind: "map";
  entries: MapEntry[];
}

export interface SeqNode {
  kind: "seq";
  items: YamlNode[];
}

export type YamlNode = ScalarNode | MapNode | SeqNode;

interface Key {
  key: string;
  colon: number;
}

class Reader extends FlowScanner {
  document(): YamlNode {
    let at = this.skipTrivia(0);
    if (this.markerAt(at)) {
      if (!this.text.startsWith("---", at)) {
        this.fail(at, "has a document end marker");
      }
      at = this.skipTrivia(this.nextLine(at));
      if (this.markerAt(at)) {
        this.fail(at, "has a document marker inside one object");
      }
    }
    if (at >= this.text.length) {
      return this.emptyAt(this.text.length).node;
    }
    const parsed = this.blockAt(at, -1);
    const rest = this.skipTrivia(this.nextLine(parsed.end));
    if (rest < this.text.length) {
      this.fail(rest, "has content after the document's value");
    }
    return parsed.node;
  }

  private blockAt(at: number, parent: number): Parsed<YamlNode> {
    if (this.isSeqItem(at)) {
      return this.sequence(at);
    }
    if (this.keyAt(at) !== undefined) {
      return this.mapping(at);
    }
    return this.valueAt(at, parent, false);
  }

  private keyAt(at: number): Key | undefined {
    const c = this.charAt(at);
    if (c === "?" && isBlank(this.charAt(at + 1))) {
      this.fail(at, "uses a complex key");
    }
    const reason = UNREAD.get(c);
    if (reason !== undefined) {
      this.fail(at, `uses ${reason}`);
    }
    if (c === '"' || c === "'") {
      return this.quotedKeyAt(at);
    }
    if (c === "" || c === "[" || c === "{" || c === "|" || c === ">") {
      return undefined;
    }
    return this.plainKeyAt(at);
  }

  private quotedKeyAt(at: number): Key | undefined {
    const end = this.quotedEnd(at);
    const colon = this.skipInline(end);
    if (this.charAt(colon) === ":" && isBlank(this.charAt(colon + 1))) {
      return { key: unquote(this.text.slice(at, end)), colon: colon + 1 };
    }
    return undefined;
  }

  private plainKeyAt(at: number): Key | undefined {
    const limit = this.lineEnd(at);
    for (let i = at; i < limit; i++) {
      const ch = this.charAt(i);
      if (ch === "#" && i > at && isInline(this.charAt(i - 1))) {
        return undefined;
      }
      if (ch === ":" && isBlank(this.charAt(i + 1))) {
        const key = this.text.slice(at, i).trim();
        return key === "" ? undefined : { key, colon: i + 1 };
      }
    }
    return undefined;
  }

  private mapping(first: number): Parsed<MapNode> {
    const column = this.column(first);
    const entries: MapEntry[] = [];
    let at = first;
    let end = first;
    for (;;) {
      const key = this.keyAt(at);
      if (key === undefined) {
        this.fail(
          at,
          "has a line that is not a key and value inside a mapping",
        );
      }
      if (entries.some((entry) => entry.key === key.key)) {
        this.fail(at, "repeats a key");
      }
      const value = this.valueAt(key.colon, column, true);
      entries.push({ key: key.key, value: value.node });
      end = value.end;
      const next = this.nextSiblingAt(end, column);
      if (next === undefined) {
        break;
      }
      at = next;
    }
    return { node: { kind: "map", entries }, end };
  }

  private nextSiblingAt(end: number, column: number): number | undefined {
    const next = this.skipTrivia(this.nextLine(end));
    if (next >= this.text.length) {
      return undefined;
    }
    if (this.markerAt(next)) {
      this.fail(next, "has a document marker inside one object");
    }
    if (this.column(next) > column) {
      this.fail(next, "has an indented line that belongs to no key");
    }
    if (this.column(next) < column || this.isSeqItem(next)) {
      return undefined;
    }
    return next;
  }

  private sequence(first: number): Parsed<SeqNode> {
    const column = this.column(first);
    const items: YamlNode[] = [];
    let at = first;
    let end = first;
    for (;;) {
      const item = this.itemAt(at, column);
      items.push(item.node);
      end = item.end;
      const next = this.nextItemAt(end, column);
      if (next === undefined) {
        break;
      }
      at = next;
    }
    return { node: { kind: "seq", items }, end };
  }

  private itemAt(at: number, column: number): Parsed<YamlNode> {
    const body = this.skipInline(at + 1);
    if (body < this.lineEnd(at) && this.charAt(body) !== "#") {
      return this.blockAt(body, column);
    }
    const next = this.skipTrivia(this.nextLine(at));
    if (
      next < this.text.length &&
      !this.markerAt(next) &&
      this.column(next) > column
    ) {
      return this.blockAt(next, column);
    }
    return this.emptyAt(body);
  }

  private nextItemAt(end: number, column: number): number | undefined {
    const next = this.skipTrivia(this.nextLine(end));
    if (next >= this.text.length) {
      return undefined;
    }
    if (this.markerAt(next)) {
      this.fail(next, "has a document marker inside one object");
    }
    if (this.column(next) !== column || !this.isSeqItem(next)) {
      return undefined;
    }
    return next;
  }

  private valueAt(
    from: number,
    parent: number,
    allowSeq: boolean,
  ): Parsed<YamlNode> {
    const start = this.skipInline(from);
    if (start >= this.lineEnd(start) || this.charAt(start) === "#") {
      return this.valueOnFollowingLines(start, parent, allowSeq);
    }
    const c = this.charAt(start);
    if (c === "|" || c === ">") {
      return this.blockScalar(start, parent);
    }
    if (c === "[" || c === "{") {
      const flow = this.flowNode(start);
      this.endOfLine(flow.end);
      return flow;
    }
    if (c === '"' || c === "'") {
      const end = this.quotedEnd(start);
      this.endOfLine(end);
      return this.scalarBetween(start, end);
    }
    return this.plainValueAt(start, parent);
  }

  private plainValueAt(start: number, parent: number): Parsed<YamlNode> {
    const c = this.charAt(start);
    const reason = UNREAD.get(c);
    if (reason !== undefined) {
      this.fail(start, `uses ${reason}`);
    }
    if (c === "?" && isBlank(this.charAt(start + 1))) {
      this.fail(start, "uses a complex key");
    }
    if (FLOW_INDICATORS.includes(c)) {
      this.fail(start, "uses a flow indicator outside a flow collection");
    }
    return this.plainAt(start, parent);
  }

  private valueOnFollowingLines(
    start: number,
    parent: number,
    allowSeq: boolean,
  ): Parsed<YamlNode> {
    const next = this.skipTrivia(this.nextLine(start));
    if (next < this.text.length && !this.markerAt(next)) {
      const nextColumn = this.column(next);
      if (nextColumn > parent) {
        return this.blockAt(next, parent);
      }
      if (allowSeq && nextColumn === parent && this.isSeqItem(next)) {
        return this.sequence(next);
      }
    }
    return this.emptyAt(start);
  }

  private endOfLine(end: number): void {
    const at = this.skipInline(end);
    const ch = this.charAt(at);
    if (!isBlank(ch) && ch !== "#") {
      this.fail(at, "has text after a value on the same line");
    }
  }

  private blockScalar(start: number, parent: number): Parsed<YamlNode> {
    let end = this.lineEnd(start);
    let line = this.nextLine(start);
    while (line < this.text.length) {
      const lineEnd = this.lineEnd(line);
      const first = this.skipInline(line);
      if (first < lineEnd) {
        if (this.column(first) <= parent) {
          break;
        }
        end = lineEnd;
      }
      line = this.nextLine(line);
    }
    return this.scalarBetween(start, end);
  }

  private plainAt(start: number, parent: number): Parsed<YamlNode> {
    let end = this.plainEndOnLine(start);
    let line = this.nextLine(start);
    while (line < this.text.length) {
      const first = this.skipInline(line);
      if (
        first >= this.lineEnd(line) ||
        this.charAt(first) === "#" ||
        this.markerAt(first) ||
        this.column(first) <= parent
      ) {
        break;
      }
      end = this.plainEndOnLine(first);
      line = this.nextLine(first);
    }
    return this.scalarBetween(start, end);
  }
}

export function parseDocument(text: string): YamlNode {
  return new Reader(text).document();
}
