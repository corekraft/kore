import { beforeEach, describe, expect, it, vi } from "vitest";
import { repositoryTree } from "../capability/index.js";
import type { TreeDeps } from "../kb/index.js";
import {
  backfillCommand,
  entriesReport,
} from "./capability-backfill-command.js";
import { fakeContext } from "./command-support.js";

vi.mock("../capability/index.js", () => ({
  repositoryTree: vi.fn(),
}));

const HEAD = [
  "---",
  "status: active",
  "summary: A fixture domain.",
  "last-verified: 2026-12-19",
];

const ALPHA_CAPABILITIES = [
  "capabilities:",
  "  [",
  "    {",
  "      id: two,",
  '      title: "Two, with a comma",',
  "      status: decided,",
  "      flag: none,",
  '      flag-reason: "A fixture",',
  "      products: [alpha],",
  "      items: [],",
  "      decided-by: [],",
  "      environments: {},",
  "    },",
  "    {",
  "      id: one,",
  '      title: "One",',
  "      status: decided,",
  "      flag: none,",
  '      flag-reason: "A fixture",',
  "      products: [alpha],",
  "      items: [],",
  "      decided-by: [],",
  "      environments: {},",
  "    },",
  "  ]",
];

function document(body: string[]): string {
  return [...HEAD, ...body, "---", "# A fixture domain", ""].join("\n");
}

function treeOf(files: Record<string, string>): TreeDeps {
  return {
    files: () => Object.keys(files),
    read: (path) => files[path] ?? null,
  };
}

const FIXTURE = treeOf({
  "docs/domains/alpha/CAPABILITIES.md": document(ALPHA_CAPABILITIES),
  "docs/domains/beta/CAPABILITIES.md": document(["capabilities: []"]),
  "docs/domains/gamma/CAPABILITIES.md": document([]),
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("entriesReport", () => {
  it("prints each entry of the domain as its id and title, sorted by id, and exits 0", () => {
    expect(entriesReport("alpha", FIXTURE)).toEqual({
      code: 0,
      stdout: "one\tOne\ntwo\tTwo, with a comma\n",
      stderr: "",
    });
  });

  it("says a domain with no entries has none, and exits 0", () => {
    expect(entriesReport("beta", FIXTURE)).toEqual({
      code: 0,
      stdout: "The domain beta has no capability entries.\n",
      stderr: "",
    });
  });

  it("refuses a domain whose CAPABILITIES file has no capabilities line, naming the problem, and exits 1", () => {
    expect(entriesReport("gamma", FIXTURE)).toEqual({
      code: 1,
      stdout: "",
      stderr:
        "docs/domains/gamma/CAPABILITIES.md:1: frontmatter capabilities is missing; write capabilities as a flow list of capability maps, or capabilities: [] when the domain has none\n",
    });
  });

  it("refuses a domain that has no CAPABILITIES file, listing the domains that do, and exits 1", () => {
    expect(entriesReport("delta", FIXTURE)).toEqual({
      code: 1,
      stdout: "",
      stderr:
        'No CAPABILITIES.md file exists for the domain "delta". The domains are: alpha, beta, gamma. Rerun with one of them.\n',
    });
  });

  it("ignores a problem in another file, and prints the entries of its domain", () => {
    const tree = treeOf({
      "docs/domains/alpha/CAPABILITIES.md": document(ALPHA_CAPABILITIES),
      "docs/domains/beta/CHARTER.md": document([]),
    });
    expect(entriesReport("alpha", tree)).toEqual({
      code: 0,
      stdout: "one\tOne\ntwo\tTwo, with a comma\n",
      stderr: "",
    });
  });
});

describe("harness capability backfill --entries", () => {
  it("refuses a run with no mode, naming the flag to give, and reads no tree", async () => {
    const { context } = fakeContext();
    await expect(backfillCommand.run(context)).rejects.toThrow(
      "harness capability backfill takes one mode. Give --entries <domain>, then rerun.",
    );
    expect(repositoryTree).not.toHaveBeenCalled();
  });

  it("refuses an empty --entries the same way", async () => {
    const { context } = fakeContext({ options: { entries: "" } });
    await expect(backfillCommand.run(context)).rejects.toThrow(
      "harness capability backfill takes one mode. Give --entries <domain>, then rerun.",
    );
    expect(repositoryTree).not.toHaveBeenCalled();
  });

  it("prints the entries of the domain read from the repository tree, and returns the report's exit code", async () => {
    vi.mocked(repositoryTree).mockResolvedValue(FIXTURE);
    const { context, out, err } = fakeContext({
      options: { entries: "alpha" },
    });
    expect(await backfillCommand.run(context)).toBe(0);
    expect(repositoryTree).toHaveBeenCalledWith(
      context.deps.runner,
      context.deps.fs,
      "/repo",
    );
    expect(out()).toBe("one\tOne\ntwo\tTwo, with a comma\n");
    expect(err()).toBe("");
  });

  it("prints the refusal on stderr and returns 1 for a domain with no CAPABILITIES file", async () => {
    vi.mocked(repositoryTree).mockResolvedValue(FIXTURE);
    const { context, out, err } = fakeContext({
      options: { entries: "delta" },
    });
    expect(await backfillCommand.run(context)).toBe(1);
    expect(out()).toBe("");
    expect(err()).toContain(
      'No CAPABILITIES.md file exists for the domain "delta"',
    );
  });

  it("declares one string flag, entries, with a help text for it", () => {
    expect(backfillCommand.options).toEqual({ entries: "string" });
    expect(Object.keys(backfillCommand.help.flags)).toEqual(["entries"]);
    expect(backfillCommand.help.flags["entries"]?.length).toBeGreaterThan(0);
  });
});
