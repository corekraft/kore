export class HoldingError extends Error {}

export type ManifestFile =
  | { path: string; mode: string; sha256: string }
  | { path: string; deleted: true };

export interface Manifest {
  ticket: number;
  base: string;
  files: ManifestFile[];
}

export const COMMIT_ID = /^[0-9a-f]{40}$/;
const DIGEST = /^[0-9a-f]{64}$/;
const FILE_MODES = new Set(["100644", "100755"]);

export const refusal = (what: string): HoldingError =>
  new HoldingError(
    `${what} Build nothing from it: report the holding commit to agent-runtime.`,
  );

const insideTheTree = (path: string): boolean =>
  !/\p{Cc}/u.test(path) &&
  path
    .split("/")
    .every(
      (part) =>
        !["", ".", ".."].includes(part) && part.toLowerCase() !== ".git",
    );

function manifestFile(entry: unknown): ManifestFile {
  const { path, mode, sha256, deleted } = Object(entry) as Record<
    string,
    unknown
  >;
  if (typeof path !== "string" || !insideTheTree(path)) {
    throw refusal(`${JSON.stringify(path)} is not a path inside the tree.`);
  }
  if (deleted === true) {
    return { path, deleted };
  }
  if (typeof mode !== "string" || !FILE_MODES.has(mode)) {
    throw refusal(`\`${path}\` has the mode ${JSON.stringify(mode)}.`);
  }
  if (typeof sha256 !== "string" || !DIGEST.test(sha256)) {
    throw refusal(`\`${path}\` has no sha256 digest.`);
  }
  return { path, mode, sha256 };
}

function fields(text: string): Record<string, unknown> {
  try {
    return Object(JSON.parse(text)) as Record<string, unknown>;
  } catch {
    throw refusal("manifest.json is not JSON.");
  }
}

export function parseManifest(text: string): Manifest {
  const { ticket, base, files } = fields(text);
  if (!Number.isSafeInteger(ticket) || (ticket as number) < 1) {
    throw refusal("manifest.json names no ticket number.");
  }
  if (typeof base !== "string" || !COMMIT_ID.test(base)) {
    throw refusal("manifest.json names no base commit.");
  }
  if (!Array.isArray(files)) {
    throw refusal("manifest.json holds no list of files.");
  }
  const read = files.map(manifestFile);
  if (new Set(read.map((file) => file.path)).size < read.length) {
    throw refusal("manifest.json names a path twice.");
  }
  return { ticket: ticket as number, base, files: read };
}
