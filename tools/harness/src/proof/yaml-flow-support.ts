import {
  FLOW_INDICATORS,
  isBlank,
  Scanner,
  unquote,
  UNREAD,
  type Parsed,
} from "./yaml-scan-support.js";
import type { MapEntry, MapNode, SeqNode, YamlNode } from "./yaml-tree.js";

export class FlowScanner extends Scanner {
  protected flowSkip(at: number): number {
    let i = at;
    for (;;) {
      const ch = this.charAt(i);
      if (isBlank(ch) && ch !== "") {
        i++;
      } else if (ch === "#") {
        i = this.lineEnd(i);
      } else {
        return i;
      }
    }
  }

  protected flowNode(at: number): Parsed<YamlNode> {
    const first = this.flowSkip(at);
    const c = this.charAt(first);
    if (c === "[") {
      return this.flowSequence(first);
    }
    if (c === "{") {
      return this.flowMapping(first);
    }
    if (c === '"' || c === "'") {
      return this.scalarBetween(first, this.quotedEnd(first));
    }
    if (first >= this.text.length || FLOW_INDICATORS.includes(c)) {
      this.fail(first, "has a flow collection with a missing item");
    }
    const reason = UNREAD.get(c);
    if (reason !== undefined) {
      this.fail(first, `uses ${reason}`);
    }
    return this.scalarBetween(first, this.flowPlainEnd(first));
  }

  protected flowSequence(at: number): Parsed<SeqNode> {
    const items: YamlNode[] = [];
    let i = this.flowSkip(at + 1);
    if (this.charAt(i) === "]") {
      return { node: { kind: "seq", items }, end: i + 1 };
    }
    for (;;) {
      if (i >= this.text.length) {
        this.fail(at, "has a flow collection with no closing bracket");
      }
      const item = this.flowNode(i);
      if (this.charAt(this.flowSkip(item.end)) === ":") {
        this.fail(at, "has a single-pair mapping inside a flow sequence");
      }
      items.push(item.node);
      i = this.flowSkip(item.end);
      if (this.charAt(i) === "]") {
        return { node: { kind: "seq", items }, end: i + 1 };
      }
      if (this.charAt(i) !== ",") {
        this.fail(at, "has a flow collection with no closing bracket");
      }
      i = this.flowSkip(i + 1);
      if (this.charAt(i) === "]") {
        return { node: { kind: "seq", items }, end: i + 1 };
      }
    }
  }

  protected flowMapping(at: number): Parsed<MapNode> {
    const entries: MapEntry[] = [];
    let i = this.flowSkip(at + 1);
    if (this.charAt(i) === "}") {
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
    if (start >= this.text.length) {
      this.fail(at, "has a flow collection with no closing brace");
    }
    const keyNode = this.flowNode(start);
    if (keyNode.node.kind !== "scalar") {
      this.fail(start, "has a complex key inside a flow mapping");
    }
    const key = unquote(keyNode.node.raw);
    if (entries.some((entry) => entry.key === key)) {
      this.fail(start, "repeats a key");
    }
    const value = this.flowValue(keyNode.end);
    entries.push({ key, value: value.node });
    if (this.charAt(value.end) === "}") {
      return { closed: true, end: value.end + 1 };
    }
    if (this.charAt(value.end) !== ",") {
      this.fail(at, "has a flow collection with no closing brace");
    }
    const after = this.flowSkip(value.end + 1);
    if (this.charAt(after) === "}") {
      return { closed: true, end: after + 1 };
    }
    return { closed: false, end: after };
  }

  private flowValue(keyEnd: number): Parsed<YamlNode> {
    const colon = this.flowSkip(keyEnd);
    if (this.charAt(colon) !== ":") {
      return { node: this.emptyAt(keyEnd).node, end: this.flowSkip(keyEnd) };
    }
    const v = this.flowSkip(colon + 1);
    const value =
      this.charAt(v) === "," || this.charAt(v) === "}"
        ? this.emptyAt(v)
        : this.flowNode(v);
    return { node: value.node, end: this.flowSkip(value.end) };
  }

  private flowPlainEnd(from: number): number {
    let end = from;
    for (let i = from; i < this.text.length; i++) {
      const ch = this.charAt(i);
      if (FLOW_INDICATORS.includes(ch)) {
        break;
      }
      if (ch === ":" && this.flowBreakAt(i + 1)) {
        break;
      }
      if (ch === "#" && i > from && isBlank(this.charAt(i - 1))) {
        break;
      }
      if (!isBlank(ch)) {
        end = i + 1;
      }
    }
    return end;
  }

  private flowBreakAt(at: number): boolean {
    const ch = this.charAt(at);
    return isBlank(ch) || FLOW_INDICATORS.includes(ch);
  }
}
