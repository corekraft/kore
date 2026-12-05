import {
  FLOW_INDICATORS,
  isBlank,
  unquote,
  UNREAD,
  type Parsed,
  type Scanner,
} from "./yaml-scanner.js";
import type { MapEntry, MapNode, SeqNode, YamlNode } from "./yaml-tree.js";

export type FlowSource = Pick<
  Scanner,
  | "text"
  | "charAt"
  | "lineEnd"
  | "fail"
  | "quotedEnd"
  | "scalarBetween"
  | "emptyAt"
>;

export class FlowScanner {
  private readonly scan: FlowSource;

  constructor(scan: FlowSource) {
    this.scan = scan;
  }

  flowNode(at: number): Parsed<YamlNode> {
    const first = this.flowSkip(at);
    const c = this.scan.charAt(first);
    if (c === "[") {
      return this.flowSequence(first);
    }
    if (c === "{") {
      return this.flowMapping(first);
    }
    if (c === '"' || c === "'") {
      return this.scan.scalarBetween(first, this.scan.quotedEnd(first));
    }
    if (first >= this.scan.text.length || FLOW_INDICATORS.includes(c)) {
      this.scan.fail(first, "has a flow collection with a missing item");
    }
    const reason = UNREAD.get(c);
    if (reason !== undefined) {
      this.scan.fail(first, `uses ${reason}`);
    }
    return this.scan.scalarBetween(first, this.flowPlainEnd(first));
  }

  private flowSkip(at: number): number {
    let i = at;
    for (;;) {
      const ch = this.scan.charAt(i);
      if (isBlank(ch) && ch !== "") {
        i++;
      } else if (ch === "#") {
        i = this.scan.lineEnd(i);
      } else {
        return i;
      }
    }
  }

  private flowSequence(at: number): Parsed<SeqNode> {
    const items: YamlNode[] = [];
    let i = this.flowSkip(at + 1);
    if (this.scan.charAt(i) === "]") {
      return { node: { kind: "seq", items }, end: i + 1 };
    }
    for (;;) {
      if (i >= this.scan.text.length) {
        this.scan.fail(at, "has a flow collection with no closing bracket");
      }
      const item = this.flowNode(i);
      if (this.scan.charAt(this.flowSkip(item.end)) === ":") {
        this.scan.fail(at, "has a single-pair mapping inside a flow sequence");
      }
      items.push(item.node);
      i = this.flowSkip(item.end);
      if (this.scan.charAt(i) === "]") {
        return { node: { kind: "seq", items }, end: i + 1 };
      }
      if (this.scan.charAt(i) !== ",") {
        this.scan.fail(at, "has a flow collection with no closing bracket");
      }
      i = this.flowSkip(i + 1);
      if (this.scan.charAt(i) === "]") {
        return { node: { kind: "seq", items }, end: i + 1 };
      }
    }
  }

  private flowMapping(at: number): Parsed<MapNode> {
    const entries: MapEntry[] = [];
    let i = this.flowSkip(at + 1);
    if (this.scan.charAt(i) === "}") {
      return { node: { kind: "map", entries }, end: i + 1 };
    }
    for (;;) {
      const next = this.flowEntry(at, i, entries);
      if (next.closed) {
        return { node: { kind: "map", entries }, end: next.end };
      }
      i = next.end;
    }
  }

  private flowEntry(
    at: number,
    start: number,
    entries: MapEntry[],
  ): { closed: boolean; end: number } {
    if (start >= this.scan.text.length) {
      this.scan.fail(at, "has a flow collection with no closing brace");
    }
    const keyNode = this.flowNode(start);
    if (keyNode.node.kind !== "scalar") {
      this.scan.fail(start, "has a complex key inside a flow mapping");
    }
    const key = unquote(keyNode.node.raw);
    if (entries.some((entry) => entry.key === key)) {
      this.scan.fail(start, "repeats a key");
    }
    const value = this.flowValue(keyNode.end);
    entries.push({ key, value: value.node });
    if (this.scan.charAt(value.end) === "}") {
      return { closed: true, end: value.end + 1 };
    }
    if (this.scan.charAt(value.end) !== ",") {
      this.scan.fail(at, "has a flow collection with no closing brace");
    }
    const after = this.flowSkip(value.end + 1);
    if (this.scan.charAt(after) === "}") {
      return { closed: true, end: after + 1 };
    }
    return { closed: false, end: after };
  }

  private flowValue(keyEnd: number): Parsed<YamlNode> {
    const colon = this.flowSkip(keyEnd);
    if (this.scan.charAt(colon) !== ":") {
      return {
        node: this.scan.emptyAt(keyEnd).node,
        end: this.flowSkip(keyEnd),
      };
    }
    const v = this.flowSkip(colon + 1);
    const value =
      this.scan.charAt(v) === "," || this.scan.charAt(v) === "}"
        ? this.scan.emptyAt(v)
        : this.flowNode(v);
    return { node: value.node, end: this.flowSkip(value.end) };
  }

  private flowPlainEnd(from: number): number {
    let end = from;
    for (let i = from; i < this.scan.text.length; i++) {
      const ch = this.scan.charAt(i);
      if (FLOW_INDICATORS.includes(ch)) {
        break;
      }
      if (ch === ":" && this.flowBreakAt(i + 1)) {
        break;
      }
      if (ch === "#" && i > from && isBlank(this.scan.charAt(i - 1))) {
        break;
      }
      if (!isBlank(ch)) {
        end = i + 1;
      }
    }
    return end;
  }

  private flowBreakAt(at: number): boolean {
    const ch = this.scan.charAt(at);
    return isBlank(ch) || FLOW_INDICATORS.includes(ch);
  }
}
