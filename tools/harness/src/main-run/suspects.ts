import { posix } from "node:path";

export interface GroupChange {
  readonly sha: string;
  readonly files: readonly string[];
}

export interface FailedTest {
  readonly file: string;
}

const RANK_FAILED_FILE = 0;
const RANK_FAILED_FOLDER = 1;
const RANK_OTHER_CODE = 2;
const RANK_DOCUMENTS_ONLY = 3;

const DOCUMENT_EXTENSION = ".md";

export function orderSuspects(
  groupOldestFirst: readonly GroupChange[],
  failed: FailedTest,
): GroupChange[] {
  if (failed.file.trim() === "") {
    throw new Error(
      "The failed test names no file. Pass the path of the spec that failed, such as tools/harness/src/flow/index.spec.ts.",
    );
  }
  const failedFolder = posix.dirname(failed.file);
  return [...groupOldestFirst]
    .reverse()
    .map((change) => ({
      change,
      rank: suspectRank(change, failed.file, failedFolder),
    }))
    .sort((left, right) => left.rank - right.rank)
    .map(({ change }) => change);
}

function suspectRank(
  change: GroupChange,
  failedFile: string,
  failedFolder: string,
): number {
  if (change.files.includes(failedFile)) {
    return RANK_FAILED_FILE;
  }
  if (change.files.every(isDocument)) {
    return RANK_DOCUMENTS_ONLY;
  }
  if (change.files.some((file) => posix.dirname(file) === failedFolder)) {
    return RANK_FAILED_FOLDER;
  }
  return RANK_OTHER_CODE;
}

function isDocument(file: string): boolean {
  return file.endsWith(DOCUMENT_EXTENSION);
}
