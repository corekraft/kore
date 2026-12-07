import { JudgeError } from "./errors.js";
import type { Api } from "./manifest-source.js";

const FIX_TYPE = /^fix(\([^)]*\))?:/;

export function isFixTitle(title: string): boolean {
  const type = FIX_TYPE.exec(title)?.[0];
  return type !== undefined && !type.includes("!");
}

export interface ClosingRef {
  readonly number: number;
  readonly owner: string;
  readonly name: string;
}

export interface ClosedIssue {
  readonly ref: string;
  readonly own: boolean;
  readonly labels: readonly string[] | undefined;
  readonly cause?: string | undefined;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const textOf = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

function refOf(value: unknown): ClosingRef | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const number = value["number"];
  const repository = value["repository"];
  if (typeof number !== "number" || !isRecord(repository)) {
    return undefined;
  }
  const owner = isRecord(repository["owner"])
    ? textOf(repository["owner"]["login"])
    : undefined;
  const name = textOf(repository["name"]);
  return owner === undefined || name === undefined
    ? undefined
    : { number, owner, name };
}

export function parseClosingRefs(value: unknown): ClosingRef[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const refs = value.map(refOf);
  return refs.every((ref): ref is ClosingRef => ref !== undefined)
    ? refs
    : undefined;
}

function jsonOf(stdout: string): unknown {
  try {
    return JSON.parse(stdout);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
}

export interface PrClosing {
  title?: string | undefined;
  closes?: ClosingRef[] | undefined;
}

export function closingOf(stdout: string): PrClosing {
  const parsed = jsonOf(stdout);
  if (!isRecord(parsed)) {
    return {};
  }
  return {
    title: textOf(parsed["title"]),
    closes: parseClosingRefs(parsed["closingIssuesReferences"]),
  };
}

function labelNames(stdout: string): string[] | undefined {
  const parsed = jsonOf(stdout);
  const labels = isRecord(parsed) ? parsed["labels"] : undefined;
  if (!Array.isArray(labels)) {
    return undefined;
  }
  const names = labels.map((label: unknown) =>
    isRecord(label) ? textOf(label["name"]) : undefined,
  );
  return names.every((name): name is string => name !== undefined)
    ? names
    : undefined;
}

type Labels = Pick<ClosedIssue, "labels" | "cause">;

async function labelsOf(
  api: Api,
  named: string,
  number: number,
): Promise<Labels> {
  let stdout: string;
  try {
    stdout = await api([
      "issue",
      "view",
      String(number),
      "--repo",
      named,
      "--json",
      "labels",
    ]);
  } catch (error) {
    if (error instanceof JudgeError) {
      return { labels: undefined, cause: error.message };
    }
    throw error;
  }
  const labels = labelNames(stdout);
  return labels === undefined
    ? {
        labels,
        cause: `gh printed no label list for ${named}#${number}. Check gh auth status, then rerun the precheck.`,
      }
    : { labels, cause: undefined };
}

export function closedIssues(
  api: Api,
  repo: string,
  refs: readonly ClosingRef[],
): Promise<ClosedIssue[]> {
  return Promise.all(
    refs.map(async (ref) => {
      const named = `${ref.owner}/${ref.name}`;
      return {
        ref: `${named}#${ref.number}`,
        own: named.toLowerCase() === repo.toLowerCase(),
        ...(await labelsOf(api, named, ref.number)),
      };
    }),
  );
}
