import { ProofError } from "./error.js";
import {
  compareFields,
  EVERY,
  type FieldReport,
  type Fielded,
} from "./fields.js";
import { splitObjects, type RenderObject } from "./objects.js";
import { parseDocument, type YamlNode } from "./yaml-tree.js";

export interface ObjectRef {
  kind: string;
  namespace: string;
  name: string;
}

export interface FieldRef {
  object: ObjectRef;
  path: string;
}

export type DifferenceChange =
  "added" | "missing" | "moved" | "resized" | "retyped" | "changed" | "text";

export interface RenderDifference {
  object: ObjectRef;
  path: string | null;
  change: DifferenceChange;
}

export interface VarianceField {
  key: string;
  object: ObjectRef;
  path: string;
}

export interface RenderVariance {
  differences: RenderDifference[];
  fields: VarianceField[];
}

export interface RenderComparison {
  identical: boolean;
  mainIdentical: boolean;
  differences: RenderDifference[];
  mainDifferences: RenderDifference[];
  leftOut: FieldRef[];
}

interface Entry {
  key: string;
  ref: ObjectRef;
  fielded: Fielded;
}

function keysOf(objects: readonly RenderObject[]): string[] {
  const seen = new Map<string, number>();
  return objects.map(({ kind, namespace, name }) => {
    const identity = JSON.stringify([kind, namespace, name]);
    const count = seen.get(identity) ?? 0;
    seen.set(identity, count + 1);
    return `${identity}#${count}`;
  });
}

function refOf({ kind, namespace, name }: RenderObject): ObjectRef {
  return { kind, namespace, name };
}

function describeRef({ kind, namespace, name }: ObjectRef): string {
  return `${kind} ${namespace === "" ? name : `${namespace}/${name}`}`;
}

function treeOf(object: RenderObject, ref: ObjectRef): YamlNode {
  try {
    return parseDocument(object.text);
  } catch (error) {
    if (error instanceof ProofError) {
      throw new ProofError(
        `${describeRef(ref)} cannot be compared: ${error.message}`,
      );
    }
    throw error;
  }
}

function entriesOf(render: string): Entry[] {
  const objects = splitObjects(render);
  const keys = keysOf(objects);
  return objects.map((object, index) => {
    const ref = refOf(object);
    return {
      key: keys[index] ?? "",
      ref,
      fielded: { text: object.text, tree: treeOf(object, ref) },
    };
  });
}

function byKey(entries: readonly Entry[]): Map<string, Entry> {
  return new Map(entries.map((entry) => [entry.key, entry] as const));
}

function objectDifferences(
  left: readonly Entry[],
  right: readonly Entry[],
): RenderDifference[] {
  const leftKeys = new Set(left.map((entry) => entry.key));
  const rightKeys = new Set(right.map((entry) => entry.key));
  const differences: RenderDifference[] = [];
  for (const entry of left) {
    if (!rightKeys.has(entry.key)) {
      differences.push({ object: entry.ref, path: null, change: "added" });
    }
  }
  for (const entry of right) {
    if (!leftKeys.has(entry.key)) {
      differences.push({ object: entry.ref, path: null, change: "missing" });
    }
  }
  if (differences.length === 0) {
    const index = left.findIndex((entry, at) => entry.key !== right[at]?.key);
    const moved = left[index];
    if (moved !== undefined) {
      differences.push({ object: moved.ref, path: null, change: "moved" });
    }
  }
  return differences;
}

function fieldDifferences(
  ref: ObjectRef,
  report: FieldReport,
): RenderDifference[] {
  const found: RenderDifference[] = report.structure.map(
    ({ path, change }) => ({ object: ref, path, change }),
  );
  for (const path of report.differing) {
    found.push({ object: ref, path, change: "changed" });
  }
  if (report.textDiffers) {
    found.push({ object: ref, path: null, change: "text" });
  }
  return found;
}

export function renderVariance(first: string, second: string): RenderVariance {
  const left = entriesOf(first);
  const right = entriesOf(second);
  const differences = objectDifferences(left, right);
  const fields: VarianceField[] = [];
  const rightByKey = byKey(right);
  for (const entry of left) {
    const other = rightByKey.get(entry.key);
    if (other !== undefined) {
      const report = compareFields(entry.fielded, other.fielded, EVERY);
      differences.push(...fieldDifferences(entry.ref, report));
      for (const path of report.leftOut) {
        fields.push({ key: entry.key, object: entry.ref, path });
      }
    }
  }
  return { differences, fields };
}

export function compareRenders(
  off: string,
  main: string,
  variance: RenderVariance,
): RenderComparison {
  const left = entriesOf(off);
  const right = entriesOf(main);
  const differences = objectDifferences(left, right);
  const leftOut: FieldRef[] = [];
  const rightByKey = byKey(right);
  for (const entry of left) {
    const other = rightByKey.get(entry.key);
    if (other !== undefined) {
      const allowed = new Set(
        variance.fields
          .filter((field) => field.key === entry.key)
          .map((field) => field.path),
      );
      const report = compareFields(entry.fielded, other.fielded, allowed);
      differences.push(...fieldDifferences(other.ref, report));
      for (const path of report.leftOut) {
        leftOut.push({ object: other.ref, path });
      }
    }
  }
  return {
    identical: differences.length === 0,
    mainIdentical: variance.differences.length === 0,
    differences,
    mainDifferences: variance.differences,
    leftOut,
  };
}
