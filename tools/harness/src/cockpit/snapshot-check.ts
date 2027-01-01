import contract from "./snapshot.schema.json" with { type: "json" };
import { MANDATE_PATTERNS } from "./mandate-patterns.js";
import { FORMATS } from "./snapshot-formats.js";

type Node = Record<string, unknown>;

const SCHEMA: Node = contract;

const KEYWORDS = new Set([
  "$schema",
  "$defs",
  "$ref",
  "title",
  "description",
  "x-maxFileBytes",
  "type",
  "enum",
  "format",
  "pattern",
  "minLength",
  "maxLength",
  "minimum",
  "maximum",
  "items",
  "maxItems",
  "properties",
  "required",
  "additionalProperties",
  "propertyNames",
]);

const PATTERNS = new Map<string, RegExp>([
  [
    "^(?![a-z0-9-]*[0-9a-f]{20})[a-z][a-z0-9-]{0,39}$",
    /^(?![a-z0-9-]*[0-9a-f]{20})[a-z][a-z0-9-]{0,39}$/u,
  ],
  ["^[^/]+$", /^[^/]+$/u],
  [
    "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?Z$",
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/u,
  ],
  [
    "^https://github\\.com/[^\\s]+/(issues|pull)/[0-9]+$",
    /^https:\/\/github\.com\/[^\s]+\/(issues|pull)\/[0-9]+$/u,
  ],
  [
    "^(?![A-Za-z0-9._-]*(ghp_|github_pat_|[0-9a-f]{20}))[A-Za-z0-9][A-Za-z0-9._-]*$",
    /^(?![A-Za-z0-9._-]*(ghp_|github_pat_|[0-9a-f]{20}))[A-Za-z0-9][A-Za-z0-9._-]*$/u,
  ],
  [
    "^(?![a-z0-9/-]*(ghp_|github_pat_|[0-9a-f]{20}))[a-z][a-z0-9-]{0,39}/[a-z][a-z0-9-]{0,39}$",
    /^(?![a-z0-9/-]*(ghp_|github_pat_|[0-9a-f]{20}))[a-z][a-z0-9-]{0,39}\/[a-z][a-z0-9-]{0,39}$/u,
  ],
  ...MANDATE_PATTERNS,
]);

const TYPES: Record<string, (value: unknown) => boolean> = {
  string: (value) => typeof value === "string",
  number: (value) => typeof value === "number" && Number.isFinite(value),
  integer: (value) => Number.isInteger(value),
  boolean: (value) => typeof value === "boolean",
  null: (value) => value === null,
  object: isObject,
  array: (value) => Array.isArray(value),
};

export function checkSnapshot(text: string): string[] {
  const cap = SCHEMA["x-maxFileBytes"] as number;
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes > cap) {
    return [
      `The document is ${bytes} bytes, over the ${cap}-byte cap (64 KiB). Remove what the layout does not need.`,
    ];
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return [`The document is not JSON: ${reason}. Fix the syntax.`];
  }
  const errors: string[] = [];
  visit(SCHEMA, value, "$", SCHEMA, errors);
  return errors;
}

export function unsupportedKeywords(): string[] {
  const found: string[] = [];
  findUnsupported(SCHEMA, "$", SCHEMA, found);
  return found;
}

function findUnsupported(
  node: unknown,
  path: string,
  root: Node,
  found: string[],
): void {
  if (!isObject(node)) {
    return;
  }
  for (const key of Object.keys(node)) {
    if (!KEYWORDS.has(key)) {
      found.push(`${path} uses ${key}, which the checker does not read`);
    }
  }
  if (
    node["$ref"] !== undefined &&
    resolveRef(node["$ref"], root) === undefined
  ) {
    found.push(
      `${path} refers to ${textOf(node["$ref"])}, which is not a definition`,
    );
  }
  if (
    node["format"] !== undefined &&
    FORMATS[textOf(node["format"])] === undefined
  ) {
    found.push(
      `${path} uses format ${textOf(node["format"])}, which the checker does not read`,
    );
  }
  if (node["pattern"] !== undefined && !PATTERNS.has(textOf(node["pattern"]))) {
    found.push(
      `${path} uses pattern ${textOf(node["pattern"])}, which the checker does not read`,
    );
  }
  for (const [name, child] of Object.entries(
    (node["properties"] as Record<string, unknown> | undefined) ?? {},
  )) {
    findUnsupported(child, `${path}.properties.${name}`, root, found);
  }
  for (const [name, child] of Object.entries(
    (node["$defs"] as Record<string, unknown> | undefined) ?? {},
  )) {
    findUnsupported(child, `${path}.$defs.${name}`, root, found);
  }
  for (const keyword of ["additionalProperties", "items", "propertyNames"]) {
    findUnsupported(node[keyword], `${path}.${keyword}`, root, found);
  }
}

function visit(
  node: Node,
  value: unknown,
  path: string,
  root: Node,
  errors: string[],
): void {
  if (node["$ref"] !== undefined) {
    visit(resolveRef(node["$ref"], root) as Node, value, path, root, errors);
    return;
  }
  if (node["type"] !== undefined && !matchesType(node["type"], value)) {
    errors.push(
      `${path} should be ${[node["type"]].flat().map(textOf).join(" or ")}, but it is ${describe(value)}.`,
    );
    return;
  }
  const allowed = node["enum"];
  if (
    Array.isArray(allowed) &&
    !allowed.some((member) => sameValue(member, value))
  ) {
    errors.push(
      `${path} is ${describe(value)}, which is not one of ${allowed.map((member) => describe(member)).join(", ")}.`,
    );
  }
  if (typeof value === "string") {
    checkString(node, value, path, errors);
  }
  if (typeof value === "number") {
    checkNumber(node, value, path, errors);
  }
  if (Array.isArray(value)) {
    checkArray(node, value, path, root, errors);
  }
  if (isObject(value)) {
    checkObject(node, value, path, root, errors);
  }
}

function checkString(
  node: Node,
  value: string,
  path: string,
  errors: string[],
): void {
  const length = Array.from(value).length;
  const minLength = node["minLength"] as number | undefined;
  const maxLength = node["maxLength"] as number | undefined;
  const pattern = node["pattern"] as string | undefined;
  const format = node["format"] as string | undefined;
  if (minLength !== undefined && length < minLength) {
    errors.push(
      `${path} is ${length} characters, under the ${minLength}-character minimum.`,
    );
  }
  if (maxLength !== undefined && length > maxLength) {
    errors.push(
      `${path} is ${length} characters, over the ${maxLength}-character limit. Shorten it.`,
    );
  }
  if (pattern !== undefined && !PATTERNS.get(pattern)?.test(value)) {
    errors.push(`${path} does not match ${pattern}.`);
  }
  if (format !== undefined && !FORMATS[format]?.(value)) {
    errors.push(`${path} is not a ${format} string.`);
  }
}

function checkNumber(
  node: Node,
  value: number,
  path: string,
  errors: string[],
): void {
  const minimum = node["minimum"] as number | undefined;
  const maximum = node["maximum"] as number | undefined;
  if (minimum !== undefined && value < minimum) {
    errors.push(`${path} is ${value}, under the minimum ${minimum}.`);
  }
  if (maximum !== undefined && value > maximum) {
    errors.push(`${path} is ${value}, over the maximum ${maximum}.`);
  }
}

function checkArray(
  node: Node,
  value: unknown[],
  path: string,
  root: Node,
  errors: string[],
): void {
  const maxItems = node["maxItems"] as number | undefined;
  if (maxItems !== undefined && value.length > maxItems) {
    errors.push(
      `${path} has ${value.length} items, over the ${maxItems}-item limit.`,
    );
  }
  if (isObject(node["items"])) {
    value.forEach((item, index) =>
      visit(node["items"] as Node, item, `${path}[${index}]`, root, errors),
    );
  }
}

function checkObject(
  node: Node,
  value: Record<string, unknown>,
  path: string,
  root: Node,
  errors: string[],
): void {
  for (const name of (node["required"] as string[] | undefined) ?? []) {
    if (!Object.hasOwn(value, name)) {
      errors.push(`${name} is required, but ${path} has no ${name}. Add it.`);
    }
  }
  const properties =
    (node["properties"] as Record<string, Node> | undefined) ?? {};
  for (const [index, [name, child]] of Object.entries(value).entries()) {
    let childPath = `${path}.${name}`;
    if (node["propertyNames"] !== undefined) {
      const place = `${path}.<key ${index + 1}>`;
      const before = errors.length;
      visit(node["propertyNames"] as Node, name, place, root, errors);
      childPath = errors.length > before ? place : childPath;
    }
    if (Object.hasOwn(properties, name)) {
      visit(properties[name] as Node, child, childPath, root, errors);
    } else if (node["additionalProperties"] === false) {
      errors.push(
        `${path} has an unknown field. Remove each field that the layout does not name; the layout is in tools/harness/src/cockpit/snapshot.schema.json.`,
      );
    } else if (isObject(node["additionalProperties"])) {
      visit(
        node["additionalProperties"] as Node,
        child,
        childPath,
        root,
        errors,
      );
    }
  }
}

function resolveRef(ref: unknown, root: Node): Node | undefined {
  const text = textOf(ref);
  if (!text.startsWith("#/$defs/")) {
    return undefined;
  }
  const defs = root["$defs"] as Record<string, Node>;
  return defs[text.slice("#/$defs/".length)];
}

function matchesType(type: unknown, value: unknown): boolean {
  return [type].flat().some((name) => TYPES[textOf(name)]?.(value) ?? false);
}

function sameValue(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function describe(value: unknown): string {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > 40 ? `${text.slice(0, 37)}...` : text;
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
