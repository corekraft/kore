import { FlowScanner } from "./yaml-flow-scanner.js";
import {
  FLOW_INDICATORS,
  isBlank,
  isInline,
  Scanner,
  type Parsed,
  unquote,
  UNREAD,
} from "./yaml-scanner.js";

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

type Key = { key: string; colon: number };

export class Reader {
  constructor(
    private readonly scan: Omit<Scanner, "lineStart">,
    private readonly flow: Pick<FlowScanner, "flowNode">,
  ) {}

  document(): YamlNode {
    let at = this.scan.skipTrivia(0);
    if (this.scan.markerAt(at)) {
      if (!this.scan.text.startsWith("---", at)) {
        this.scan.fail(at, "has a document end marker");
      }
      at = this.scan.skipTrivia(this.scan.nextLine(at));
      if (this.scan.markerAt(at)) {
        this.scan.fail(at, "has a document marker inside one object");
      }
    }
    if (at >= this.scan.text.length) {
      return this.scan.emptyAt(this.scan.text.length).node;
    }
    const parsed = this.blockAt(at, -1);
    const rest = this.scan.skipTrivia(this.scan.nextLine(parsed.end));
    if (rest < this.scan.text.length) {
      this.scan.fail(rest, "has content after the document's value");
    }
    return parsed.node;
  }

  private blockAt(at: number, parent: number): Parsed<YamlNode> {
    if (this.scan.isSeqItem(at)) {
      return this.sequence(at);
    }
    if (this.keyAt(at) !== undefined) {
      return this.mapping(at);
    }
    return this.valueAt(at, parent, false);
  }

  private keyAt(at: number): Key | undefined {
    const c = this.scan.charAt(at);
    if (c === "?" && isBlank(this.scan.charAt(at + 1))) {
      this.scan.fail(at, "uses a complex key");
    }
    const reason = UNREAD.get(c);
    if (reason !== undefined) {
      this.scan.fail(at, `uses ${reason}`);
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
    const end = this.scan.quotedEnd(at);
    const colon = this.scan.skipInline(end);
    if (
      this.scan.charAt(colon) === ":" &&
      isBlank(this.scan.charAt(colon + 1))
    ) {
      return { key: unquote(this.scan.text.slice(at, end)), colon: colon + 1 };
    }
    return undefined;
  }

  private plainKeyAt(at: number): Key | undefined {
    const limit = this.scan.lineEnd(at);
    for (let i = at; i < limit; i++) {
      const ch = this.scan.charAt(i);
      if (ch === "#" && i > at && isInline(this.scan.charAt(i - 1))) {
        return undefined;
      }
      if (ch === ":" && isBlank(this.scan.charAt(i + 1))) {
        const key = this.scan.text.slice(at, i).trim();
        return key === "" ? undefined : { key, colon: i + 1 };
      }
    }
    return undefined;
  }

  private mapping(first: number): Parsed<MapNode> {
    const column = this.scan.column(first);
    const entries: MapEntry[] = [];
    let at = first;
    let end = first;
    for (;;) {
      const key = this.keyAt(at);
      if (key === undefined) {
        this.scan.fail(
          at,
          "has a line that is not a key and value inside a mapping",
        );
      }
      if (entries.some((entry) => entry.key === key.key)) {
        this.scan.fail(at, "repeats a key");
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
    const next = this.scan.skipTrivia(this.scan.nextLine(end));
    if (next >= this.scan.text.length) {
      return undefined;
    }
    if (this.scan.markerAt(next)) {
      this.scan.fail(next, "has a document marker inside one object");
    }
    if (this.scan.column(next) > column) {
      this.scan.fail(next, "has an indented line that belongs to no key");
    }
    if (this.scan.column(next) < column || this.scan.isSeqItem(next)) {
      return undefined;
    }
    return next;
  }

  private sequence(first: number): Parsed<SeqNode> {
    const column = this.scan.column(first);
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
    const body = this.scan.skipInline(at + 1);
    if (body < this.scan.lineEnd(at) && this.scan.charAt(body) !== "#") {
      return this.blockAt(body, column);
    }
    const next = this.scan.skipTrivia(this.scan.nextLine(at));
    if (
      next < this.scan.text.length &&
      !this.scan.markerAt(next) &&
      this.scan.column(next) > column
    ) {
      return this.blockAt(next, column);
    }
    return this.scan.emptyAt(body);
  }

  private nextItemAt(end: number, column: number): number | undefined {
    const next = this.scan.skipTrivia(this.scan.nextLine(end));
    if (next >= this.scan.text.length) {
      return undefined;
    }
    if (this.scan.markerAt(next)) {
      this.scan.fail(next, "has a document marker inside one object");
    }
    if (this.scan.column(next) !== column || !this.scan.isSeqItem(next)) {
      return undefined;
    }
    return next;
  }

  private valueAt(
    from: number,
    parent: number,
    allowSeq: boolean,
  ): Parsed<YamlNode> {
    const start = this.scan.skipInline(from);
    if (start >= this.scan.lineEnd(start) || this.scan.charAt(start) === "#") {
      return this.valueOnFollowingLines(start, parent, allowSeq);
    }
    const c = this.scan.charAt(start);
    if (c === "|" || c === ">") {
      return this.blockScalar(start, parent);
    }
    if (c === "[" || c === "{") {
      const flow = this.flow.flowNode(start);
      this.endOfLine(flow.end);
      return flow;
    }
    if (c === '"' || c === "'") {
      const end = this.scan.quotedEnd(start);
      this.endOfLine(end);
      return this.scan.scalarBetween(start, end);
    }
    return this.plainValueAt(start, parent);
  }

  private plainValueAt(start: number, parent: number): Parsed<YamlNode> {
    const c = this.scan.charAt(start);
    const reason = UNREAD.get(c);
    if (reason !== undefined) {
      this.scan.fail(start, `uses ${reason}`);
    }
    if (c === "?" && isBlank(this.scan.charAt(start + 1))) {
      this.scan.fail(start, "uses a complex key");
    }
    if (FLOW_INDICATORS.includes(c)) {
      this.scan.fail(start, "uses a flow indicator outside a flow collection");
    }
    return this.plainAt(start, parent);
  }

  private valueOnFollowingLines(
    start: number,
    parent: number,
    allowSeq: boolean,
  ): Parsed<YamlNode> {
    const next = this.scan.skipTrivia(this.scan.nextLine(start));
    if (next < this.scan.text.length && !this.scan.markerAt(next)) {
      const nextColumn = this.scan.column(next);
      if (nextColumn > parent) {
        return this.blockAt(next, parent);
      }
      if (allowSeq && nextColumn === parent && this.scan.isSeqItem(next)) {
        return this.sequence(next);
      }
    }
    return this.scan.emptyAt(start);
  }

  private endOfLine(end: number): void {
    const at = this.scan.skipInline(end);
    const ch = this.scan.charAt(at);
    if (!isBlank(ch) && ch !== "#") {
      this.scan.fail(at, "has text after a value on the same line");
    }
  }

  private blockScalar(start: number, parent: number): Parsed<YamlNode> {
    let end = this.scan.lineEnd(start);
    let line = this.scan.nextLine(start);
    while (line < this.scan.text.length) {
      const lineEnd = this.scan.lineEnd(line);
      const first = this.scan.skipInline(line);
      if (first < lineEnd) {
        if (this.scan.column(first) <= parent) {
          break;
        }
        end = lineEnd;
      }
      line = this.scan.nextLine(line);
    }
    return this.scan.scalarBetween(start, end);
  }

  private plainAt(start: number, parent: number): Parsed<YamlNode> {
    let end = this.scan.plainEndOnLine(start);
    let line = this.scan.nextLine(start);
    while (line < this.scan.text.length) {
      const first = this.scan.skipInline(line);
      if (
        first >= this.scan.lineEnd(line) ||
        this.scan.charAt(first) === "#" ||
        this.scan.markerAt(first) ||
        this.scan.column(first) <= parent
      ) {
        break;
      }
      end = this.scan.plainEndOnLine(first);
      line = this.scan.nextLine(first);
    }
    return this.scan.scalarBetween(start, end);
  }
}

export function parseDocument(text: string): YamlNode {
  const scan = new Scanner(text);
  return new Reader(scan, new FlowScanner(scan)).document();
}
