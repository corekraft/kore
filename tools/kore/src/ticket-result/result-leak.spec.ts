import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, expect, test } from "vitest";
import {
  ProcessRunner,
  type Runner,
  type RunResult,
} from "../runtime/index.js";
import { commitResult, unpackResult } from "./result.js";

const run = promisify(execFile);
const ticket = 1234;
const token =
  ["ghp", "_"].join("") + "a1B2c3D4e5F6g7H8i9J0".repeat(2).slice(0, 36);
const mib = 1024 * 1024;
const dirs: string[] = [];

type Entry = { path: string; content?: string; mode?: string; deleted?: true };

class ScanningRunner implements Runner {
  readonly scannedPaths: string[] = [];
  private readonly processes = new ProcessRunner();

  async run(
    command: string,
    args: readonly string[],
    options?: Parameters<Runner["run"]>[2],
  ): Promise<RunResult> {
    if (command !== "trufflehog") {
      return this.processes.run(command, args, options);
    }
    const files = args.filter((arg) => isAbsolute(arg));
    this.scannedPaths.push(...files);
    const findings: string[] = [];
    for (const file of files) {
      if ((await readFile(file, "utf8")).includes(token)) {
        findings.push(JSON.stringify({ DetectorName: "Github", file }));
      }
    }
    return { stdout: findings.join("\n"), stderr: "", code: 0 };
  }
}

afterEach(async () => {
  await Promise.all(
    dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })),
  );
});

const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const git = async (cwd: string, ...args: string[]) =>
  (await run("git", ["-C", cwd, ...args])).stdout.trim();

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), "ticket-result-"));
  dirs.push(dir);
  const repository = join(dir, "repository");
  await mkdir(join(repository, "docs"), { recursive: true });
  await writeFile(join(repository, "docs", "base.md"), "base\n");
  await symlink("base.md", join(repository, "docs", "linked"));
  await git(repository, "init", "-q", "-b", "main");
  await git(repository, "config", "user.name", "T");
  await git(repository, "config", "user.email", "t@example.invalid");
  await git(repository, "add", "-A");
  await git(repository, "commit", "-q", "-m", "base");
  return {
    dir,
    repository,
    worktree: join(dir, "worktree"),
    base: await git(repository, "rev-parse", "HEAD"),
  };
}

const digestOf = (base: string, files: Entry[]) =>
  hash(
    `${ticket}\n${base}\n` +
      [...files]
        .sort((a, b) => (a.path < b.path ? -1 : 1))
        .map((e) =>
          e.deleted
            ? `${e.path}\0deleted\n`
            : `${e.path}\0${e.mode ?? "100644"}\0${hash(e.content ?? "")}\n`,
        )
        .join(""),
  );

async function resultFile(
  f: { dir: string; base: string },
  files: Entry[],
  digest = digestOf(f.base, files),
) {
  const entries = files.map((e) =>
    e.deleted
      ? { path: e.path, deleted: true }
      : {
          path: e.path,
          mode: e.mode ?? "100644",
          content: Buffer.from(e.content ?? "").toString("base64"),
        },
  );
  const file = join(f.dir, "result.json");
  await writeFile(
    file,
    JSON.stringify({
      ticket,
      base: f.base,
      digest,
      named: files.map((e) => e.path),
      files: entries,
    }),
  );
  return file;
}

async function prepared(files: Entry[]) {
  const f = await fixture();
  const result = await resultFile(f, files);
  const { digest } = await unpackResult(
    result,
    f.repository,
    f.worktree,
    new ScanningRunner(),
  );
  return { ...f, result, digest };
}

test("refuses a path the reader must not receive", async () => {
  const paths = [
    "src/main.ts",
    "docs/note.txt",
    "docs/agents/guide.md",
    "docs/AGENTS.md",
    "docs/claude.md",
    "docs/a\u0001.md",
    "docs/a\tb.md",
    "docs/../x.md",
    "docs/linked/x.md",
  ];
  for (const path of paths) {
    const f = await fixture();
    const result = await resultFile(f, [{ path, content: "text" }]);
    await expect(
      unpackResult(result, f.repository, f.worktree, new ScanningRunner()),
      path,
    ).rejects.toThrow();
  }
});

test("refuses a file mode other than 100644 and a result over the size limits", async () => {
  const many = (count: number, content: string): Entry[] =>
    Array.from({ length: count }, (_, i) => ({
      path: `docs/f${i}.md`,
      content,
    }));
  const cases: Entry[][] = [
    [{ path: "docs/run.md", content: "text", mode: "100755" }],
    many(201, "x"),
    [{ path: "docs/big.md", content: "x".repeat(mib + 1) }],
    many(6, "x".repeat(mib)),
  ];
  for (const files of cases) {
    const f = await fixture();
    const result = await resultFile(f, files);
    await expect(
      unpackResult(result, f.repository, f.worktree, new ScanningRunner()),
    ).rejects.toThrow();
  }
});

test("refuses a deletion of a file the base does not hold, and a digest that is not the files'", async () => {
  const f = await fixture();
  const gone = await resultFile(f, [{ path: "docs/absent.md", deleted: true }]);
  const wrong = await resultFile(
    f,
    [{ path: "docs/note.md", content: "x" }],
    "0".repeat(64),
  );

  await expect(
    unpackResult(gone, f.repository, f.worktree, new ScanningRunner()),
  ).rejects.toThrow();
  await expect(
    unpackResult(wrong, f.repository, f.worktree, new ScanningRunner()),
  ).rejects.toThrow();
});

test("refuses a secret the scanner finds, and keeps it out of the worktree", async () => {
  const f = await fixture();
  const scanner = new ScanningRunner();
  const result = await resultFile(f, [
    { path: "docs/note.md", content: `key ${token}\n` },
  ]);

  await expect(
    unpackResult(result, f.repository, f.worktree, scanner),
  ).rejects.toThrow("The secret scan found 1 secret(s)");
  expect(scanner.scannedPaths).toEqual([join(f.worktree, "docs/note.md")]);
  expect(
    await readFile(join(f.worktree, "docs/note.md"), "utf8").catch(() => ""),
  ).not.toContain(token);
});

test("returns only the digest and the file count, with no path and no content", async () => {
  const f = await fixture();
  const files = [{ path: "docs/note.md", content: "SANDBOX-TEXT" }];
  const scanner = new ScanningRunner();
  const answer = await unpackResult(
    await resultFile(f, files),
    f.repository,
    f.worktree,
    scanner,
  );

  expect(answer).toEqual({ digest: digestOf(f.base, files), files: 1 });
  expect(scanner.scannedPaths).toEqual([join(f.worktree, "docs/note.md")]);
  expect(JSON.stringify(answer)).not.toMatch(/SANDBOX-TEXT|docs\/note\.md/);
});

test("commits the reviewed files when the digest matches", async () => {
  const f = await prepared([{ path: "docs/note.md", content: "reviewed" }]);

  const sha = await commitResult(f.result, f.worktree, f.digest, "docs: note");

  expect(await git(f.worktree, "rev-parse", "HEAD")).toBe(sha);
  expect(
    await git(f.worktree, "show", "--name-only", "--format=", "HEAD"),
  ).toBe("docs/note.md");
});

test("a second commit of the same result returns the commit that the first one made, and makes none", async () => {
  const f = await prepared([{ path: "docs/note.md", content: "reviewed" }]);
  const first = await commitResult(
    f.result,
    f.worktree,
    f.digest,
    "docs: note",
  );

  const second = await commitResult(
    f.result,
    f.worktree,
    f.digest,
    "docs: note",
  );

  expect(second).toBe(first);
  expect(await git(f.worktree, "rev-list", "--count", `${f.base}..HEAD`)).toBe(
    "1",
  );
});

test("refuses a file in the worktree that the result does not name, and commits nothing", async () => {
  const f = await prepared([{ path: "docs/note.md", content: "reviewed" }]);
  await writeFile(join(f.worktree, "docs/extra.md"), "unread");

  await expect(
    commitResult(f.result, f.worktree, f.digest, "docs: note"),
  ).rejects.toThrow();
  expect(await git(f.worktree, "rev-parse", "HEAD")).toBe(f.base);
});

test("refuses a file changed after its digest was read, and commits nothing", async () => {
  const changed = await prepared([
    { path: "docs/note.md", content: "reviewed" },
  ]);
  await writeFile(
    join(changed.worktree, "docs/note.md"),
    "changed after review",
  );
  await expect(
    commitResult(
      changed.result,
      changed.worktree,
      changed.digest,
      "docs: note",
    ),
  ).rejects.toThrow();
});

test("refuses a file the result names that is missing from the worktree, and commits nothing", async () => {
  const missing = await prepared([
    { path: "docs/note.md", content: "reviewed" },
  ]);
  await rm(join(missing.worktree, "docs/note.md"));
  await expect(
    commitResult(
      missing.result,
      missing.worktree,
      missing.digest,
      "docs: note",
    ),
  ).rejects.toThrow();
});

test("refuses a digest that is not the result's, and commits nothing", async () => {
  const other = await prepared([{ path: "docs/note.md", content: "reviewed" }]);
  await expect(
    commitResult(other.result, other.worktree, "0".repeat(64), "docs: note"),
  ).rejects.toThrow();
  expect(await git(other.worktree, "rev-parse", "HEAD")).toBe(other.base);
});
