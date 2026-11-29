// The repository tree the capability status reads: every tracked path, with the text of only the domain documents, the ADRs and the flag manifest preloaded. The runner and file system are faked (ADR 0098).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { describe, expect, it, vi } from "vitest";
import type { FileSystem, Runner } from "../runtime/index.js";
import { repositoryTree } from "./tree.js";

const ROOT = "/repo";

/** A runner whose `git ls-files` lists the given paths, NUL-separated as git prints them. */
function runnerListing(paths: string[], code = 0, stderr = ""): Runner {
  return {
    run: vi.fn(() =>
      Promise.resolve({
        code,
        stdout: paths.join("\0"),
        stderr,
      }),
    ),
  } as unknown as Runner;
}

/** A file system that reads the given files and rejects every other path with ENOENT. */
function filesystem(files: Record<string, string>): FileSystem {
  return {
    readFile: vi.fn((path: string) => {
      const text = files[path];
      if (text === undefined) {
        const error = Object.assign(new Error(`ENOENT ${path}`), {
          code: "ENOENT",
        });
        return Promise.reject(error);
      }
      return Promise.resolve(text);
    }),
  } as unknown as FileSystem;
}

describe("repositoryTree", () => {
  it("lists every tracked path, and reads the text of the documents, ADRs and manifest only", async () => {
    const tree = await repositoryTree(
      runnerListing([
        "docs/domains/knowledge/CAPABILITIES.md",
        "docs/decisions/0193-each-domain.md",
        "infra/catalog/flags.yaml",
        "tools/harness/src/kb/index.ts",
      ]),
      filesystem({
        "/repo/docs/domains/knowledge/CAPABILITIES.md": "list",
        "/repo/docs/decisions/0193-each-domain.md": "adr",
        "/repo/infra/catalog/flags.yaml": "manifest",
        "/repo/tools/harness/src/kb/index.ts": "source",
      }),
      ROOT,
    );
    expect(tree.files()).toEqual([
      "docs/domains/knowledge/CAPABILITIES.md",
      "docs/decisions/0193-each-domain.md",
      "infra/catalog/flags.yaml",
      "tools/harness/src/kb/index.ts",
    ]);
    expect(tree.read("docs/domains/knowledge/CAPABILITIES.md")).toBe("list");
    expect(tree.read("docs/decisions/0193-each-domain.md")).toBe("adr");
    expect(tree.read("infra/catalog/flags.yaml")).toBe("manifest");
    expect(tree.read("tools/harness/src/kb/index.ts")).toBeNull();
  });

  it("lists the tracked and untracked files that are not ignored, from the repository root", async () => {
    const run = vi.fn(
      (_command: string, _args: readonly string[], _options?: unknown) =>
        Promise.resolve({ code: 0, stdout: "", stderr: "" }),
    );
    await repositoryTree({ run } as unknown as Runner, filesystem({}), ROOT);
    const [command, args, options] = run.mock.calls[0] ?? [];
    expect(command).toBe("git");
    expect(args).toEqual([
      "ls-files",
      "--cached",
      "--others",
      "--exclude-standard",
      "-z",
    ]);
    expect(options).toEqual({ cwd: ROOT });
  });

  it("leaves a listed file out of reads when it cannot be read, as a deleted file is", async () => {
    const tree = await repositoryTree(
      runnerListing(["docs/domains/knowledge/CHARTER.md"]),
      filesystem({}),
      ROOT,
    );
    expect(tree.read("docs/domains/knowledge/CHARTER.md")).toBeNull();
  });

  it("names git and its stderr when the listing fails", async () => {
    await expect(
      repositoryTree(
        runnerListing([], 128, "fatal: not a git repository"),
        filesystem({}),
        ROOT,
      ),
    ).rejects.toThrow("git ls-files failed: fatal: not a git repository");
  });
});
