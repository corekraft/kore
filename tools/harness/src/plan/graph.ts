/**
 * The work graph, built from issues (ADR 0192). Pure: the caller reads GitHub
 * and passes the issues in, so nothing here runs a process or touches the
 * network. `graph-check`, `lanes-ready` and the trial measurement all read it.
 */

/** The issues cannot form a graph: the message names the issue and what to fix. Only buildWorkGraph's expected refusals are this class. */
export class GraphBuildError extends Error {}

export const SHAPES = [
  "decision",
  "contract",
  "impl",
  "live-proof",
  "activation",
  "dev-tooling",
] as const;

export type Shape = (typeof SHAPES)[number];
export type EdgeKind = "needed-to-build" | "needed-to-prove";
export type IssueState = "open" | "closed";

/** One issue as the caller read it from GitHub. */
export interface IssueInput {
  readonly number: number;
  readonly state: IssueState;
  readonly labels: readonly string[];
  readonly body: string;
  /** The numbers of the issues this one is blocked by (GitHub blocked-by links). */
  readonly blockedBy: readonly number[];
  /** The logins assigned to the issue, when the caller read them from GitHub. */
  readonly assignees?: readonly string[];
  /** When the issue was created, as GitHub reports it (ISO 8601), when the caller read it. */
  readonly createdAt?: string;
}

export interface GraphNode {
  readonly number: number;
  readonly state: IssueState;
  readonly shape: Shape | undefined;
  readonly product: string | undefined;
  /** The paths in the ## Files section, in order, each listed once. */
  readonly files: readonly string[];
  /** Whether the ticket is an owner action (`ready-for-human`). */
  readonly ownerAction: boolean;
  /** Whether the issue is a spec parent (`spec`). A spec stays a node; only the shape rule skips it. */
  readonly spec: boolean;
}

export interface GraphEdge {
  readonly blocker: number;
  readonly blocked: number;
  /** Derived from the blocked ticket's shape: into a live proof or activation, needed-to-prove. */
  readonly kind: EdgeKind;
  /** The blocked ticket carries `edge:hot-file`: the link exists only because the two share a file. */
  readonly hotFile: boolean;
}

export interface WorkGraph {
  readonly nodes: ReadonlyMap<number, GraphNode>;
  readonly edges: readonly GraphEdge[];
}

const SHAPE_PREFIX = "shape:";
const PRODUCT_PREFIX = "product-";
const HOT_FILE_LABEL = "edge:hot-file";
const OWNER_ACTION_LABEL = "ready-for-human";
const SPEC_LABEL = "spec";
const PROOF_SHAPES: ReadonlySet<Shape> = new Set(["live-proof", "activation"]);

export function buildWorkGraph(issues: readonly IssueInput[]): WorkGraph {
  const nodes = new Map<number, GraphNode>();
  for (const issue of issues) {
    if (nodes.has(issue.number)) {
      throw new GraphBuildError(
        `Issue #${issue.number} is listed twice, so the graph cannot tell the two apart. List each issue once.`,
      );
    }
    nodes.set(issue.number, nodeOf(issue));
  }
  const edges: GraphEdge[] = [];
  for (const issue of issues) {
    const blocked = nodes.get(issue.number);
    const hotFile = issue.labels.includes(HOT_FILE_LABEL);
    for (const blocker of new Set(issue.blockedBy)) {
      if (!nodes.has(blocker)) {
        throw new GraphBuildError(
          `Issue #${issue.number} is blocked by #${blocker}, which is not in the issue list. Read #${blocker} too, open or closed, and build the graph again.`,
        );
      }
      edges.push({
        blocker,
        blocked: issue.number,
        kind: kindOf(blocked?.shape),
        hotFile,
      });
    }
  }
  return { nodes, edges };
}

function nodeOf(issue: IssueInput): GraphNode {
  return {
    number: issue.number,
    state: issue.state,
    shape: shapeOf(issue),
    product: productOf(issue),
    files: filesOf(issue.body),
    ownerAction: issue.labels.includes(OWNER_ACTION_LABEL),
    spec: issue.labels.includes(SPEC_LABEL),
  };
}

function shapeOf(issue: IssueInput): Shape | undefined {
  const labels = issue.labels.filter((label) => label.startsWith(SHAPE_PREFIX));
  if (labels.length > 1) {
    throw new GraphBuildError(
      `Issue #${issue.number} carries ${labels.length} shape labels (${labels.join(", ")}). Keep exactly one.`,
    );
  }
  const label = labels[0];
  if (label === undefined) {
    return undefined;
  }
  const value = label.slice(SHAPE_PREFIX.length);
  if (!isShape(value)) {
    throw new GraphBuildError(
      `Issue #${issue.number} carries the label ${label}, which is not a shape. Use one of: ${SHAPES.map((s) => SHAPE_PREFIX + s).join(", ")}.`,
    );
  }
  return value;
}

const SHAPE_NAMES: ReadonlySet<string> = new Set<string>(SHAPES);

function isShape(value: string): value is Shape {
  return SHAPE_NAMES.has(value);
}

function productOf(issue: IssueInput): string | undefined {
  const labels = issue.labels.filter((label) =>
    label.startsWith(PRODUCT_PREFIX),
  );
  if (labels.length > 1) {
    throw new GraphBuildError(
      `Issue #${issue.number} carries ${labels.length} product labels (${labels.join(", ")}). Keep exactly one.`,
    );
  }
  return labels[0]?.slice(PRODUCT_PREFIX.length);
}

function kindOf(shape: Shape | undefined): EdgeKind {
  return shape !== undefined && PROOF_SHAPES.has(shape)
    ? "needed-to-prove"
    : "needed-to-build";
}

/** The paths named in a body's `## Files` section; none when it has no such section. */
function filesOf(body: string): string[] {
  const files: string[] = [];
  let inSection = false;
  for (const line of body.split(/\r?\n/)) {
    if (/^## Files\s*$/.test(line)) {
      inSection = true;
      continue;
    }
    if (!inSection) {
      continue;
    }
    if (/^#{1,2} /.test(line)) {
      break;
    }
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    const path = bullet === null ? "" : pathOf(bullet[1] ?? "");
    if (path !== "" && !files.includes(path)) {
      files.push(path);
    }
  }
  return files;
}

/** A bullet's path: its first code span, else the first word that looks like a path. */
function pathOf(text: string): string {
  const span = /`([^`]+)`/.exec(text);
  if (span !== null) {
    return (span[1] ?? "").trim();
  }
  const word = text
    .split(/\s+/)
    .map((token) => token.replace(/^\(+/, "").replace(/[,;:.)]+$/, ""))
    .find((token) => /[/.]/.test(token));
  return word ?? "";
}
