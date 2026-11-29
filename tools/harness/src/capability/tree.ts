// The repository tree the capability status reads. Its listing is every tracked path; its text is preloaded only for the domain documents, the ADRs and the flag manifest, since the status reads no other file (ADR 0193, #2281).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { FLAG_MANIFEST } from "../flag/index.js";
import type { TreeDeps } from "../kb/index.js";
import {
  CommandError,
  type FileSystem,
  type Runner,
} from "../runtime/index.js";

const ENOENT = "ENOENT";
const EISDIR = "EISDIR";
/** The domain documents and ADRs, at the root or in a domain folder. */
const DOCUMENTS = /^docs\/(decisions|domains)\//;

/** Whether the status reads a path's text: a domain document, an ADR, or the flag manifest. */
const isRead = (path: string): boolean =>
  path === FLAG_MANIFEST || DOCUMENTS.test(path);

/** A file's text, or null when it cannot be read as a file (ENOENT, EISDIR); any other failure is rethrown. */
async function textOf(fs: FileSystem, path: string): Promise<string | null> {
  try {
    return await fs.readFile(path);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== ENOENT && code !== EISDIR) {
      throw error;
    }
    return null;
  }
}

/** The tracked and untracked-but-not-ignored paths under root, with the text of the paths the status reads. */
export async function repositoryTree(
  runner: Runner,
  fs: FileSystem,
  root: string,
): Promise<TreeDeps> {
  const listed = await runner.run(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { cwd: root },
  );
  if (listed.code !== 0) {
    throw new CommandError(
      `git ls-files failed: ${listed.stderr.trim()}. Run the command inside the repository.`,
    );
  }
  const files = listed.stdout.split("\0").filter((path) => path !== "");
  const texts = new Map<string, string>();
  for (const path of files.filter(isRead)) {
    const text = await textOf(fs, `${root}/${path}`);
    if (text !== null) {
      texts.set(path, text);
    }
  }
  return {
    files: () => files,
    read: (path) => texts.get(path) ?? null,
  };
}
