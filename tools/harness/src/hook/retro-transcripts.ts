import { basename, join, sep } from "node:path";
import type { FileSystem, Runner } from "../runtime/index.js";
import type { SessionSource, SessionText } from "./retro-scan.js";
import {
  extendSpan,
  parseLine,
  readTranscript,
  type Span,
} from "./retro-transcript.js";

export { transcriptSecrets } from "./retro-secrets.js";

const PROBE_BYTES = 256 * 1024;
const DEFAULT_BRANCHES = new Set(["main", "master", "HEAD"]);

export interface RepoCheckouts {
  main: string;
  worktrees: readonly string[];
  branches: readonly string[];
}

const encodePath = (path: string): string => path.replace(/[^a-zA-Z0-9]/g, "-");

const insideOf = (path: string, base: string): boolean =>
  path === base || path.startsWith(base + sep);

function lineBelongs(line: string, roots: string[], branches: Set<string>) {
  try {
    const event = JSON.parse(line) as { cwd?: unknown; gitBranch?: unknown };
    const cwdInside =
      typeof event.cwd === "string" &&
      roots.some((root) => insideOf(event.cwd as string, root));
    return cwdInside || branches.has(event.gitBranch as string);
  } catch {
    return false;
  }
}

export async function repoTranscriptDirs(
  fs: FileSystem,
  projectsDir: string,
  { main, worktrees, branches }: RepoCheckouts,
): Promise<string[]> {
  const roots = [...new Set([main, ...worktrees])];
  const names = new Set(roots.map(encodePath));
  const branchSet = new Set(branches.filter((b) => !DEFAULT_BRANCHES.has(b)));
  const belongs = async (dir: string): Promise<boolean> => {
    let files: string[];
    try {
      files = (await fs.readdir(dir)).filter((f) => f.endsWith(".jsonl"));
    } catch {
      return false;
    }
    for (const file of files) {
      let head: string;
      try {
        head = await fs.readHead(join(dir, file), PROBE_BYTES);
      } catch {
        continue;
      }
      if (
        head.includes(main) ||
        head.split("\n").some((line) => lineBelongs(line, roots, branchSet))
      ) {
        return true;
      }
    }
    return false;
  };
  let entries: string[];
  try {
    entries = await fs.readdir(projectsDir);
  } catch {
    return [];
  }
  const found: string[] = [];
  for (const name of entries) {
    const dir = join(projectsDir, name);
    if (
      (await fs.isDirectory(dir)) &&
      (names.has(basename(dir)) || (await belongs(dir)))
    ) {
      found.push(dir);
    }
  }
  return found.sort();
}

async function git(runner: Runner, cwd: string, args: string[]) {
  const result = await runner.run("git", args, { cwd });
  return result.code === 0 ? result.stdout : "";
}

export async function defaultDirs(
  fs: FileSystem,
  runner: Runner,
  root: string,
  home: string,
): Promise<string[]> {
  const listed = await git(runner, root, ["worktree", "list", "--porcelain"]);
  const worktrees = listed
    .split("\n")
    .filter((line) => line.startsWith("worktree "))
    .map((line) => line.slice("worktree ".length));
  const common = (
    await git(runner, root, [
      "rev-parse",
      "--path-format=absolute",
      "--git-common-dir",
    ])
  ).trim();
  const main = worktrees[0] ?? (common ? join(common, "..") : root);
  const refs = await git(runner, root, [
    "for-each-ref",
    "--format=%(refname:short)",
    "refs/heads",
    "refs/remotes",
  ]);
  const branches = refs
    .split("\n")
    .filter(Boolean)
    .map((name) => name.replace(/^origin\//, ""));
  return await repoTranscriptDirs(fs, join(home, ".claude", "projects"), {
    main,
    worktrees: worktrees.length > 0 ? worktrees : [main],
    branches,
  });
}

export interface TranscriptFile extends Span {
  id: string;
  path: string;
  chars: number;
}

async function indexFile(
  fs: FileSystem,
  path: string,
  id: string,
): Promise<TranscriptFile> {
  const span: Span = { first: null, last: null };
  let chars = 0;
  let line = 0;
  for await (const raw of fs.readLines(path)) {
    chars += raw.length + 1;
    line++;
    const parsed = parseLine(raw, line);
    if (parsed !== "skipped" && parsed !== null) {
      extendSpan(span, parsed);
    }
  }
  return { id, path, chars, ...span };
}

export async function indexTranscripts(
  fs: FileSystem,
  dirs: readonly string[],
): Promise<TranscriptFile[]> {
  const byId = new Map<string, TranscriptFile>();
  for (const dir of dirs) {
    for (const name of (await fs.readdir(dir)).filter((n) =>
      n.endsWith(".jsonl"),
    )) {
      const file = await indexFile(
        fs,
        join(dir, name),
        basename(name, ".jsonl"),
      );
      if (file.chars >= (byId.get(file.id)?.chars ?? -1)) {
        byId.set(file.id, file);
      }
    }
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

export function transcriptSource(
  fs: FileSystem,
  file: TranscriptFile,
): SessionSource {
  return {
    id: file.id,
    first: file.first,
    last: file.last,
    read: () => readTranscript(file.id, fs.readLines(file.path)),
  };
}

export async function readTranscripts(
  fs: FileSystem,
  dirs: readonly string[],
): Promise<SessionText[]> {
  const byId = new Map<string, SessionText>();
  for (const dir of dirs) {
    for (const name of (await fs.readdir(dir)).filter((n) =>
      n.endsWith(".jsonl"),
    )) {
      const id = basename(name, ".jsonl");
      const text = await fs.readFile(join(dir, name));
      if (text.length >= (byId.get(id)?.text.length ?? -1)) {
        byId.set(id, { id, text });
      }
    }
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}
