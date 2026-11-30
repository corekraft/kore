import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { readDomainDocuments, type DomainDocuments } from "../kb/index.js";
import type { Runner, RunResult } from "../runtime/index.js";
import {
  FILE_LIMIT,
  parsePullRequest,
  readCharters,
  readIssueLabels,
  readPullRequest,
} from "./pr-read.js";
import type { ProductRow } from "./table.js";

vi.mock("../kb/index.js", () => ({
  readDomainDocuments: vi.fn(),
}));

const REPO = "corekraft/kore";
const ROOT = "/repo";
const MAP = "docs/domains/context-map.md";
const FACTORY = "docs/domains/factory/CHARTER.md";
const PORTAL = "docs/domains/portal/CHARTER.md";

/**
 * A runner whose every gh call answers with the given result, a success with no output by default. The
 * run spy comes back beside the runner, so a spec asserts on the calls without naming the method unbound.
 */
function runnerReturning(result: Partial<RunResult> = {}): {
  runner: Runner;
  run: Mock;
} {
  const run = vi
    .fn()
    .mockResolvedValue({ stdout: "", stderr: "", code: 0, ...result });
  return { runner: { run: (...args) => run(...args) }, run };
}

/** A file system over the given texts, by absolute path; a path it does not hold reads as missing. */
function filesystem(files: Record<string, string>) {
  return {
    readFile: vi.fn((path: string) => {
      const text = files[path];
      return text === undefined
        ? Promise.reject(
            Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" }),
          )
        : Promise.resolve(text);
    }),
  };
}

const ROWS: ProductRow[] = [
  { slug: "factory", kind: "domain", name: "Factory", items: [] },
  { slug: "portal", kind: "dormant", name: "Portal", items: [] },
  { slug: "ship-an-app", kind: "cross-domain", name: "Ship", items: [] },
  { slug: "none", kind: "none", name: "No product yet", items: [] },
];

const DOCUMENTS: DomainDocuments = {
  charters: [
    { file: FACTORY, domain: "factory", owns: ["tools/kore/src/factory/**"] },
  ],
  capabilities: [],
  problems: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readDomainDocuments).mockReturnValue(DOCUMENTS);
});

describe("parsePullRequest", () => {
  it("reads the body and the path of each changed file, in gh's order", () => {
    const stdout =
      '{"body":"Refs #5","files":[{"path":"a.ts","additions":1,"deletions":0},{"path":"b.md","additions":2,"deletions":1}]}';

    expect(parsePullRequest(stdout, REPO, 12)).toEqual({
      body: "Refs #5",
      files: ["a.ts", "b.md"],
    });
  });

  it("reads a null body as an empty one, since gh gives null for a pull request with no body", () => {
    expect(parsePullRequest('{"body":null,"files":[]}', REPO, 12)).toEqual({
      body: "",
      files: [],
    });
  });

  it("refuses output that is not JSON, naming the PR and the rerun", () => {
    expect(() => parsePullRequest("not json", REPO, 12)).toThrow(
      "gh returned unreadable output for PR #12; rerun harness products pr-paths 12 --repo corekraft/kore.",
    );
  });

  it("refuses a files value that is not a list, or a file with no path, as unreadable", () => {
    const rerun =
      "gh returned unreadable output for PR #12; rerun harness products pr-paths 12 --repo corekraft/kore.";

    expect(() =>
      parsePullRequest('{"body":"x","files":"a.ts"}', REPO, 12),
    ).toThrow(rerun);
    expect(() =>
      parsePullRequest('{"body":"x","files":[{"name":"a.ts"}]}', REPO, 12),
    ).toThrow(rerun);
  });

  it("refuses a file list at gh's limit, since gh may have cut it short and no path is then checked", () => {
    const files = Array.from({ length: FILE_LIMIT }, (_, index) => ({
      path: `f${index}.ts`,
    }));
    const stdout = JSON.stringify({ body: "", files });

    expect(() => parsePullRequest(stdout, REPO, 12)).toThrow(
      "gh lists 100 changed files for PR #12, the most one read takes, so the list may be cut short and no path is checked. Split the pull request below 100 files, then rerun harness products pr-paths 12 --repo corekraft/kore.",
    );
  });
});

describe("readPullRequest", () => {
  it("reads the body and the files through gh, for the named repository, in the checkout", async () => {
    const { runner, run } = runnerReturning({
      stdout: '{"body":"Refs #5","files":[{"path":"a.ts"}]}',
    });

    const view = await readPullRequest(runner, ROOT, REPO, 12);

    expect(run).toHaveBeenCalledWith(
      "gh",
      ["pr", "view", "12", "--repo", REPO, "--json", "body,files"],
      { cwd: ROOT },
    );
    expect(view).toEqual({ body: "Refs #5", files: ["a.ts"] });
  });

  it("refuses a failed gh call, naming the PR and the fix", async () => {
    const { runner } = runnerReturning({
      code: 1,
      stderr: "no pull request found\n",
    });

    await expect(readPullRequest(runner, ROOT, REPO, 12)).rejects.toThrow(
      "gh pr view failed for PR #12: no pull request found. Check gh auth status and the PR number, then rerun harness products pr-paths 12 --repo corekraft/kore.",
    );
  });
});

describe("readIssueLabels", () => {
  it("reads the names of an issue's labels through gh, for the named repository", async () => {
    const { runner, run } = runnerReturning({
      stdout: '{"labels":[{"name":"bug"},{"name":"product-images"}]}',
    });

    const labels = await readIssueLabels(runner, ROOT, REPO, 34);

    expect(run).toHaveBeenCalledWith(
      "gh",
      ["issue", "view", "34", "--repo", REPO, "--json", "labels"],
      { cwd: ROOT },
    );
    expect(labels).toEqual(["bug", "product-images"]);
  });

  it("refuses a failed gh call for the issue, naming the fix", async () => {
    const { runner } = runnerReturning({
      code: 1,
      stderr: "Could not resolve\n",
    });

    await expect(readIssueLabels(runner, ROOT, REPO, 34)).rejects.toThrow(
      "gh issue view failed for issue #34: Could not resolve. Check gh auth status and the issue number, then rerun harness products pr-paths with the same flags.",
    );
  });

  it("refuses output with no label list, naming the rerun", async () => {
    const { runner } = runnerReturning({ stdout: '{"labels":"bug"}' });

    await expect(readIssueLabels(runner, ROOT, REPO, 34)).rejects.toThrow(
      "gh returned unreadable labels for issue #34; rerun harness products pr-paths with the same flags.",
    );
  });
});

describe("readCharters, the owns lists the audit checks against", () => {
  it("reads the charter of each domain and dormant row, and hands the context map's text in as the platform list", async () => {
    const fs = filesystem({
      [`${ROOT}/${FACTORY}`]: "factory charter",
      [`${ROOT}/${PORTAL}`]: "portal charter",
    });

    const charters = await readCharters(fs, ROOT, ROWS, "map text");

    expect(charters).toEqual(DOCUMENTS.charters);
    expect(fs.readFile.mock.calls.map(([path]) => path)).toEqual([
      `${ROOT}/${FACTORY}`,
      `${ROOT}/${PORTAL}`,
    ]);
    const tree = vi.mocked(readDomainDocuments).mock.calls[0]?.[0];
    expect(tree?.files()).toEqual([MAP, FACTORY, PORTAL]);
    expect(tree?.read(MAP)).toBe("map text");
    expect(tree?.read(FACTORY)).toBe("factory charter");
  });

  it("refuses a domain row whose charter file is missing, naming the file and the fix", async () => {
    const fs = filesystem({ [`${ROOT}/${PORTAL}`]: "portal charter" });

    await expect(readCharters(fs, ROOT, ROWS, "map text")).rejects.toThrow(
      "docs/domains/factory/CHARTER.md is missing; the products table names its domain, so write the charter with an owns: list, then rerun.",
    );
  });

  it("refuses a charter the kb reader finds malformed, naming each file, line and fix", async () => {
    vi.mocked(readDomainDocuments).mockReturnValue({
      charters: [],
      capabilities: [],
      problems: [
        {
          file: FACTORY,
          line: 1,
          message: "frontmatter owns is missing",
          fix: "write owns as a flow list of globs over tracked paths",
        },
      ],
    });
    const fs = filesystem({
      [`${ROOT}/${FACTORY}`]: "factory charter",
      [`${ROOT}/${PORTAL}`]: "portal charter",
    });

    await expect(readCharters(fs, ROOT, ROWS, "map text")).rejects.toThrow(
      "docs/domains/factory/CHARTER.md:1: frontmatter owns is missing; write owns as a flow list of globs over tracked paths",
    );
  });

  it("rethrows a read error that is not a missing file, since only a missing charter is the refusal above", async () => {
    const fs = {
      readFile: vi.fn(() =>
        Promise.reject(
          Object.assign(new Error("permission denied"), { code: "EACCES" }),
        ),
      ),
    };

    await expect(readCharters(fs, ROOT, ROWS, "map text")).rejects.toThrow(
      "permission denied",
    );
  });
});
