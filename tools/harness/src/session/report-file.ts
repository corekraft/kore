import { isAbsolute, join, relative, sep } from "node:path";
import { CommandError } from "../runtime/index.js";
import type { FileSystem, Links } from "../runtime/index.js";

export const REPORT_DIR = ".kore/report";

export interface Report {
  seq: number;
  outcome: "done" | "blocked";
  summary: string;
  at: string;
  plan?: string;
}

export function reportDirOf(cwd: string): string {
  return join(cwd, REPORT_DIR);
}

export function reportPath(cwd: string, name: string): string {
  return join(reportDirOf(cwd), `${name}.json`);
}

function isStrictlyInside(dir: string, path: string): boolean {
  const rel = relative(dir, path);
  return rel !== "" && rel.split(sep)[0] !== ".." && !isAbsolute(rel);
}

export async function isInsideReportDir(
  fs: Pick<FileSystem, "exists">,
  links: Links | undefined,
  cwd: string,
  path: string,
): Promise<boolean> {
  const dir = reportDirOf(cwd);
  if (!isStrictlyInside(dir, path)) {
    return false;
  }
  if (!(await fs.exists(path))) {
    return true;
  }
  if (links === undefined) {
    return false;
  }
  const [realDir, realPath] = await Promise.all([
    links.realpath(dir),
    links.realpath(path),
  ]);
  return isStrictlyInside(realDir, realPath);
}

function isReport(value: unknown): value is Report {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const { seq, outcome, summary, at, plan } = value as Partial<
    Record<keyof Report, unknown>
  >;
  return (
    typeof seq === "number" &&
    Number.isInteger(seq) &&
    seq >= 1 &&
    (outcome === "done" || outcome === "blocked") &&
    typeof summary === "string" &&
    typeof at === "string" &&
    (plan === undefined || typeof plan === "string")
  );
}

export async function readReport(
  fs: Pick<FileSystem, "exists" | "readFile">,
  path: string,
): Promise<Report | undefined> {
  if (!(await fs.exists(path))) {
    return undefined;
  }
  const text = await fs.readFile(path);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = undefined;
  }
  if (!isReport(parsed)) {
    throw new CommandError(
      `Report ${path} is not a valid session report; delete it and run session report again.`,
    );
  }
  return parsed;
}

export function noticeLine(
  name: string,
  outcome: Report["outcome"],
  seq: number,
  path: string,
): string {
  return `${name} ${outcome} seq ${seq}: ${path}`;
}
