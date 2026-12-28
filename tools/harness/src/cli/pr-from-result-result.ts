import { resolve } from "node:path";
import { JudgeError } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { said } from "./pr-from-result-text.js";
import { secretFoundIn } from "./pr-from-result-readings.js";
import { sumOf, type SumFile } from "./pr-from-result-sum.js";

export interface ResultFacts {
  file: string;
  ticket: number;
  base: string;
  digest: string;
  paths: string[];
  written: string[];
}

const SANDBOX_RUN = /^[a-z0-9-]{1,63}$/u;

export function sandboxRunOf(options: Record<string, unknown>): string {
  const value = options["sandbox-run"];
  if (value === undefined) {
    throw new JudgeError(
      "The option --sandbox-run is missing, so nothing was read or changed; pass the sandbox run name that the lead gives, with lower-case letters, digits and hyphens, at most 63 characters.",
    );
  }
  if (typeof value !== "string") {
    throw new JudgeError(
      "The option --sandbox-run has no name after it, so nothing was read or changed; pass the sandbox run name that the lead gives, with lower-case letters, digits and hyphens, at most 63 characters.",
    );
  }
  if (!SANDBOX_RUN.test(value)) {
    throw new JudgeError(
      `The --sandbox-run value ${said(value)} is not a sandbox run name, so nothing was read or changed; use up to 63 lower-case letters, digits and hyphens, such as run-7261-a.`,
    );
  }
  return value;
}

export async function resultOf(context: CommandContext): Promise<ResultFacts> {
  const { deps } = context;
  if (context.operand === undefined) {
    throw new JudgeError(
      "Missing the result file, so nothing was read; pass the path of a result.json file as the operand, then rerun.",
    );
  }
  const file = resolve(deps.cwd, context.operand);
  const text = await deps.fs.readFile(file).catch(() => {
    throw new JudgeError(
      `The result file cannot be read at ${file}, so nothing was read; pass the path of a result.json file that exists.`,
    );
  });
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new JudgeError(
      "The result file is not JSON, so nothing was read; write the result as one JSON object, then rerun.",
    );
  }
  return { file, ...factsOf(value) };
}

function factsOf(value: unknown): Omit<ResultFacts, "file"> {
  const record = (value ?? {}) as Record<string, unknown>;
  const { ticket, base, digest, files } = record;
  if (
    typeof ticket !== "number" ||
    !Number.isSafeInteger(ticket) ||
    ticket < 1
  ) {
    throw new JudgeError(
      "The result's ticket is not a positive whole number, so nothing was unpacked; set ticket to the ticket number, then rerun.",
    );
  }
  if (typeof base !== "string" || !/^[0-9a-f]{40}$/u.test(base)) {
    throw new JudgeError(
      "The result's base is not a full 40-character commit id, so nothing was unpacked; set base to the commit that the worktree starts on, then rerun.",
    );
  }
  if (typeof digest !== "string") {
    throw new JudgeError(
      "The result has no digest, so nothing was unpacked; set digest to the SHA-256 of the result, then rerun.",
    );
  }
  if (!Array.isArray(files)) {
    throw new JudgeError(
      "The result has no files list, so nothing was unpacked; set files to the list of changed files, then rerun.",
    );
  }
  const paths = files.map(pathOf);
  if (!paths.every((path): path is string => typeof path === "string")) {
    throw new JudgeError(
      "A file in the result has no string path, so nothing was unpacked; give each file a string path, then rerun.",
    );
  }
  refuseUnsafePath(paths);
  const entries = files as Record<string, unknown>[];
  if (
    entries.some(
      (entry) => entry.deleted !== true && typeof entry.content !== "string",
    )
  ) {
    throw new JudgeError(
      "A written file in the result has no base64 content, so nothing was unpacked; give each written file its content as base64, then rerun.",
    );
  }
  refuseSecretIn(entries);
  if (sumOf(ticket, base, entries.map(sumFileOf)) !== digest) {
    throw new JudgeError(
      "The result's digest does not match its files, so nothing was unpacked; recompute the digest from the files, then rerun.",
    );
  }
  const written = entries
    .filter((entry) => entry.deleted !== true)
    .map((entry) => entry.path as string);
  return { ticket, base, digest, paths, written };
}

const SAFE_PATH = /^[A-Za-z0-9._/,-]+$/u;

function refuseUnsafePath(paths: string[]): void {
  const found = paths.findIndex(
    (path) =>
      !SAFE_PATH.test(path) ||
      path.split("/").some((part) => part.startsWith("-")),
  );
  if (found >= 0) {
    throw new JudgeError(
      `Changed file number ${found + 1} of the result holds a character outside the allowed set, so nothing was unpacked; use only letters, digits, dots, underscores, hyphens, slashes and commas, and no path part may start with a hyphen; rename the file, then rerun.`,
    );
  }
}

function refuseSecretIn(entries: Record<string, unknown>[]): void {
  const found = entries.findIndex((entry) => {
    const path = entry.path as string;
    const content =
      entry.deleted === true
        ? Buffer.alloc(0)
        : Buffer.from(entry.content as string, "base64");
    return secretFoundIn(Buffer.from(path, "utf8")) || secretFoundIn(content);
  });
  if (found >= 0) {
    throw new JudgeError(
      `Changed file number ${found + 1} of the result holds a secret form in its path or its content, so nothing was unpacked; remove the secret from the file and make a new result, then rerun.`,
    );
  }
}

export function checkedDigest(
  result: ResultFacts,
  given: unknown,
): string | undefined {
  if (typeof given !== "string") {
    return undefined;
  }
  if (given !== result.digest) {
    throw new JudgeError(
      `The --digest ${given} does not match the result's digest ${result.digest}, so nothing was installed or committed; pass the digest that the unpack step printed.`,
    );
  }
  return given;
}

function pathOf(entry: unknown): unknown {
  return typeof entry === "object" && entry !== null
    ? (entry as { path?: unknown }).path
    : undefined;
}

function sumFileOf(entry: Record<string, unknown>): SumFile {
  const path = entry.path as string;
  if (entry.deleted === true) {
    return { path, deleted: true };
  }
  return {
    path,
    content: Buffer.from(entry.content as string, "base64"),
  };
}
