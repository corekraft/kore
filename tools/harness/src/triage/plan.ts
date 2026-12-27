import { checkCapabilityLine } from "../capability/index.js";
import { SHAPES } from "../plan/index.js";

export const NEEDS_TRIAGE = "needs-triage";

const AGENT = "ready-for-agent";
const HUMAN = "ready-for-human";
const HELD = ["needs-info", "wontfix"];
const SECRET_PATH = "secret-path";
const SHAPE_PREFIX = "shape:";
const PRODUCT_PREFIX = "product-";
const SHAPE_LINE = /^\*\*Shape:\*\*[ \t]*`?(?:shape:)?([a-z-]+)`?[ \t.]*$/m;
const BLOCKED_LINE = /^[ \t]*(?:\*\*)?Blocked by:(?:\*\*)?(.*)$/gim;
const REFERENCE = /(?<![\w/])#(\d+)/g;

export interface TriageIssue {
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly labels: readonly string[];
}

export interface TriageCapability {
  readonly on: boolean;
  readonly known: ReadonlyMap<string, ReadonlySet<string>>;
}

export interface TriagePlan {
  readonly outcome: "ready-for-agent" | "ready-for-human" | "left";
  readonly add: readonly string[];
  readonly remove: readonly string[];
  readonly message: string;
}

export function blockersIn(body: string): number[] {
  const numbers = [...body.matchAll(BLOCKED_LINE)].flatMap((line) =>
    [...(line[1] ?? "").matchAll(REFERENCE)].map((found) => Number(found[1])),
  );
  return [...new Set(numbers)];
}

function shapeFromBody(body: string): string | undefined {
  const named = SHAPE_LINE.exec(body.replace(/\r\n/g, "\n"))?.[1];
  return SHAPES.some((shape) => shape === named)
    ? `${SHAPE_PREFIX}${named}`
    : undefined;
}

function counted(kind: string, count: number): string[] {
  if (count === 1) {
    return [];
  }
  return [
    count === 0
      ? `it has no ${kind} label`
      : `it has ${count} ${kind} labels, and triage needs exactly one`,
  ];
}

export type Kind = "shape" | "product";

function capabilityReason(
  body: string,
  capability: TriageCapability | undefined,
): string[] {
  if (capability?.on !== true) {
    return [];
  }
  const checked = checkCapabilityLine(body, capability.known);
  if (checked.ok) {
    return [];
  }
  return [
    `its Capability line is not valid: ${checked.error.replace(/\.$/, "")}`,
  ];
}

function labelled(issue: TriageIssue, prefix: string): string[] {
  return issue.labels.filter((label) => label.startsWith(prefix));
}

export function missingKinds(
  issue: TriageIssue,
  reserved: string | undefined,
  rejected: boolean,
): Kind[] {
  const excluded = [...HELD, HUMAN].some((label) =>
    issue.labels.includes(label),
  );
  const shapes =
    labelled(issue, SHAPE_PREFIX).length ||
    (shapeFromBody(issue.body) === undefined ? 0 : 1);
  const products = labelled(issue, PRODUCT_PREFIX).length;
  if (
    reserved !== undefined ||
    rejected ||
    excluded ||
    shapes > 1 ||
    products > 1
  ) {
    return [];
  }
  return [
    ...(shapes === 0 ? ["shape" as const] : []),
    ...(products === 0 ? ["product" as const] : []),
  ];
}

function matchPhrase(rule: string, charterOn: boolean): string {
  if (!charterOn) {
    return `matches the reserved category \`${rule}\``;
  }
  return rule === SECRET_PATH
    ? "names a secret path"
    : `matches the hard limit \`${rule}\``;
}

export function planTriage(
  issue: TriageIssue,
  reserved: string | undefined,
  rejected = false,
  proposed: readonly string[] = [],
  charterOn = false,
  capability?: TriageCapability,
): TriagePlan {
  const has = (label: string) => issue.labels.includes(label);
  const labels = { ...issue, labels: [...issue.labels, ...proposed] };
  const shapes = labelled(labels, SHAPE_PREFIX);
  const products = labelled(labels, PRODUCT_PREFIX);
  const fromBody = shapes.length === 0 ? shapeFromBody(issue.body) : undefined;
  const shape = fromBody === undefined ? [] : [fromBody];

  if (reserved !== undefined || has(HUMAN)) {
    const add = [...shape, ...(has(HUMAN) ? [] : [HUMAN])];
    const remove = [NEEDS_TRIAGE, ...(has(AGENT) ? [AGENT] : [])];
    const why =
      reserved === undefined
        ? `it is already labelled ${HUMAN}`
        : `its title or body ${matchPhrase(reserved, charterOn)}`;
    return {
      outcome: "ready-for-human",
      add,
      remove,
      message: `Triage sent this issue to the owner: ${why}. No agent builds it. Labels added: ${add.join(", ") || "none"}; removed: ${remove.join(", ")}.`,
    };
  }

  const reasons = [
    ...(rejected
      ? [
          `a rejected decision sent it to triage to be planned again; after planning it, remove ${NEEDS_TRIAGE} and add ${AGENT} by hand`,
        ]
      : []),
    ...HELD.filter(has).map((label) => `it is labelled ${label}`),
    ...counted("shape", shapes.length + shape.length),
    ...counted("product", products.length),
    ...capabilityReason(issue.body, capability),
  ];
  if (reasons.length > 0) {
    return {
      outcome: "left",
      add: [],
      remove: [],
      message: `Triage could not triage this issue, so it keeps ${NEEDS_TRIAGE}: ${reasons.join("; ")}.`,
    };
  }

  const add = [...proposed, ...shape, ...(has(AGENT) ? [] : [AGENT])];
  return {
    outcome: "ready-for-agent",
    add,
    remove: [NEEDS_TRIAGE],
    message: `Triage moved this issue to ${AGENT} with ${[...shapes, ...shape].join("")} and ${products.join("")}. Labels added: ${add.join(", ") || "none"}; removed: ${NEEDS_TRIAGE}.`,
  };
}
