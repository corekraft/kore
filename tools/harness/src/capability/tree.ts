import { ACTIVATION_RECORDS, FLAG_MANIFEST } from "../flag/index.js";
import type { TreeDeps } from "../kb/index.js";
import {
  CommandError,
  type FileSystem,
  type Runner,
} from "../runtime/index.js";

const ENOENT = "ENOENT";
const EISDIR = "EISDIR";
const DOCUMENTS = /^docs\/(decisions|domains)\//;

const isRead = (path: string): boolean =>
  path === FLAG_MANIFEST || path === ACTIVATION_RECORDS || DOCUMENTS.test(path);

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
