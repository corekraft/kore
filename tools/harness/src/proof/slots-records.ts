// Reads the rehearsal records under .kore/rehearsal into the summaries the slot order reads (plan 18, Step 7; ADR 0194). A record is read here only; one that cannot be read is refused, naming its file and the fix.
import { join } from "node:path";
import type { FileSystem } from "../runtime/index.js";
import { ProofError } from "./error.js";
import { EVIDENCE_DIRECTORY } from "./rehearsal-outcome.js";
import type { RehearsalSummary } from "./slots.js";

type ReadsRecords = Pick<FileSystem, "readdir" | "readFile">;

const FULL_SHA = /^[0-9a-f]{40}$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The exit codes of a record's tests, refused when the record holds none it can read. */
function codesOf(value: Record<string, unknown>, fix: string): number[] {
  const { tests } = value;
  if (!Array.isArray(tests)) {
    throw new ProofError(`The rehearsal record has no tests list. ${fix}`);
  }
  return tests.map((test) => {
    if (!isObject(test) || typeof test["code"] !== "number") {
      throw new ProofError(
        `A test in the rehearsal record has no exit code. ${fix}`,
      );
    }
    return test["code"];
  });
}

/**
 * The summary of one parsed record: its flag, its head and whether it passed, which needs at
 * least one test, every test at exit 0, and both renders clean. A record that names no flag or no
 * full head, or whose parts it cannot read, is refused, naming the file.
 */
export function summaryOf(value: unknown, path: string): RehearsalSummary {
  const fix = `Delete ${path}, then rehearse its flag again with proof rehearse.`;
  if (
    !isObject(value) ||
    typeof value["flag"] !== "string" ||
    value["flag"] === ""
  ) {
    throw new ProofError(`The rehearsal record ${path} names no flag. ${fix}`);
  }
  if (typeof value["head"] !== "string" || !FULL_SHA.test(value["head"])) {
    throw new ProofError(
      `The rehearsal record ${path} names no full head SHA. ${fix}`,
    );
  }
  if (
    typeof value["offRenderIdentical"] !== "boolean" ||
    typeof value["onRenderOk"] !== "boolean"
  ) {
    throw new ProofError(
      `The rehearsal record ${path} lacks its render results. ${fix}`,
    );
  }
  const codes = codesOf(value, fix);
  const passed =
    codes.length > 0 &&
    codes.every((code) => code === 0) &&
    value["offRenderIdentical"] &&
    value["onRenderOk"];
  return { flag: value["flag"], head: value["head"], passed };
}

/** The names in the directory; one that does not exist holds no record yet, so it is an empty listing. */
async function listingOf(
  fs: ReadsRecords,
  directory: string,
): Promise<string[]> {
  try {
    return await fs.readdir(directory);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

/** Parses one record file's text, refusing text that is not JSON and naming the file. */
function parsed(text: string, path: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ProofError(
      `The rehearsal record ${path} is not JSON, so it cannot say what was rehearsed. Delete it, then rehearse its flag again with proof rehearse.`,
    );
  }
}

/** One summary per record under .kore/rehearsal, in file name order; a checkout or render directory is not a record and is skipped. */
export async function readRehearsals(
  fs: ReadsRecords,
  root: string,
): Promise<RehearsalSummary[]> {
  const directory = join(root, EVIDENCE_DIRECTORY);
  const names = (await listingOf(fs, directory))
    .filter((name) => name.endsWith(".json"))
    .sort();
  const summaries: RehearsalSummary[] = [];
  for (const name of names) {
    const path = join(directory, name);
    summaries.push(summaryOf(parsed(await fs.readFile(path), path), path));
  }
  return summaries;
}
