import type { MapNode, SeqNode, Span, YamlNode } from "./yaml-tree.js";

export type FieldChange = "added" | "missing" | "moved" | "resized" | "retyped";

export interface FieldDifference {
  path: string;
  change: FieldChange;
}

export interface FieldDiff {
  structure: FieldDifference[];
  changed: string[];
}

export interface Fielded {
  text: string;
  tree: YamlNode;
}

export const EVERY = "every";

export type LeftOut = ReadonlySet<string> | typeof EVERY;

export interface FieldReport {
  structure: FieldDifference[];
  differing: string[];
  leftOut: string[];
  textDiffers: boolean;
}

export function childPath(path: string, segment: string | number): string {
  const escaped = String(segment).replace(/~/g, "~0").replace(/\//g, "~1");
  return `${path}/${escaped}`;
}

export function fieldDiff(left: YamlNode, right: YamlNode): FieldDiff {
  const diff: FieldDiff = { structure: [], changed: [] };
  compareNodes(left, right, "", diff);
  return diff;
}

function compareNodes(
  left: YamlNode,
  right: YamlNode,
  path: string,
  diff: FieldDiff,
): void {
  if (left.kind === "scalar" && right.kind === "scalar") {
    if (left.raw !== right.raw) {
      diff.changed.push(path);
    }
    return;
  }
  if (left.kind === "seq" && right.kind === "seq") {
    compareSeq(left, right, path, diff);
    return;
  }
  if (left.kind === "map" && right.kind === "map") {
    compareMap(left, right, path, diff);
    return;
  }
  diff.structure.push({ path, change: "retyped" });
}

function compareSeq(
  left: SeqNode,
  right: SeqNode,
  path: string,
  diff: FieldDiff,
): void {
  if (left.items.length !== right.items.length) {
    diff.structure.push({ path, change: "resized" });
    return;
  }
  left.items.forEach((item, index) => {
    const other = right.items[index];
    if (other !== undefined) {
      compareNodes(item, other, childPath(path, index), diff);
    }
  });
}

function compareMap(
  left: MapNode,
  right: MapNode,
  path: string,
  diff: FieldDiff,
): void {
  const rightByKey = new Map(
    right.entries.map((entry) => [entry.key, entry.value] as const),
  );
  const leftKeys = left.entries.map((entry) => entry.key);
  const rightKeys = right.entries.map((entry) => entry.key);
  const leftSet = new Set(leftKeys);
  const added = leftKeys.filter((key) => !rightByKey.has(key));
  const missing = rightKeys.filter((key) => !leftSet.has(key));
  for (const key of added) {
    diff.structure.push({ path: childPath(path, key), change: "added" });
  }
  for (const key of missing) {
    diff.structure.push({ path: childPath(path, key), change: "missing" });
  }
  if (
    added.length === 0 &&
    missing.length === 0 &&
    leftKeys.some((key, index) => key !== rightKeys[index])
  ) {
    diff.structure.push({ path, change: "moved" });
  }
  for (const entry of left.entries) {
    const other = rightByKey.get(entry.key);
    if (other !== undefined) {
      compareNodes(entry.value, other, childPath(path, entry.key), diff);
    }
  }
}

export function scalarSpans(node: YamlNode): Map<string, Span> {
  const spans = new Map<string, Span>();
  collectSpans(node, "", spans);
  return spans;
}

function collectSpans(
  node: YamlNode,
  path: string,
  spans: Map<string, Span>,
): void {
  if (node.kind === "scalar") {
    spans.set(path, node.span);
    return;
  }
  if (node.kind === "map") {
    for (const entry of node.entries) {
      collectSpans(entry.value, childPath(path, entry.key), spans);
    }
    return;
  }
  node.items.forEach((item, index) => {
    collectSpans(item, childPath(path, index), spans);
  });
}

export function maskSpans(text: string, spans: readonly Span[]): string {
  const latestFirst = [...spans].sort((a, b) => b.start - a.start);
  let masked = text;
  for (const span of latestFirst) {
    masked = masked.slice(0, span.start) + masked.slice(span.end);
  }
  return masked;
}

function spansOf(spans: Map<string, Span>, paths: readonly string[]): Span[] {
  return paths.flatMap((path) => {
    const span = spans.get(path);
    return span === undefined ? [] : [span];
  });
}

export function compareFields(
  left: Fielded,
  right: Fielded,
  leftOut: LeftOut,
): FieldReport {
  const diff = fieldDiff(left.tree, right.tree);
  const isLeftOut = (path: string): boolean =>
    leftOut === EVERY || leftOut.has(path);
  const differing = diff.changed.filter((path) => !isLeftOut(path));
  const leftSpans = scalarSpans(left.tree);
  const rightSpans = scalarSpans(right.tree);
  const omitted =
    leftOut === EVERY
      ? diff.changed
      : [...leftOut].filter(
          (path) => leftSpans.has(path) && rightSpans.has(path),
        );
  let textDiffers = false;
  if (diff.structure.length === 0 && differing.length === 0) {
    const leftMasked = maskSpans(left.text, spansOf(leftSpans, omitted));
    const rightMasked = maskSpans(right.text, spansOf(rightSpans, omitted));
    textDiffers = leftMasked !== rightMasked;
  }
  return {
    structure: diff.structure,
    differing,
    leftOut: omitted,
    textDiffers,
  };
}
