import { beforeEach, describe, expect, it, vi } from "vitest";
import { localFlagOn } from "../judge/index.js";
import { IdeaRepository } from "../idea/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { promote } from "./guardrail-promote-commands.js";
import { repoOf } from "./judge-shared.js";
import { openLedger } from "./ledger-commands.js";
import { ownerStopOf } from "./owner-stop-gate.js";
import { markerTrustFor, ownerLogin } from "./poll-helpers.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  localFlagOn: vi.fn(),
}));
vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  IdeaRepository: vi.fn(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  bundleMainRoot: vi.fn(),
}));
vi.mock("./judge-shared.js", () => ({ repoOf: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./owner-stop-gate.js", () => ({ ownerStopOf: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({
  ownerLogin: vi.fn(),
  markerTrustFor: vi.fn(),
}));

const INVENTORY = JSON.stringify({
  guardrails: [
    {
      rule: "bare-glob",
      kind: "bash",
      mode: "audit",
      owner: "hooks/bare-glob",
    },
  ],
});
const SCAN = JSON.stringify({
  rules: {
    audit: [{ rule: "bare-glob", warnings: 5, heeded: 5, overridden: 0 }],
  },
});
const FILES: Record<string, string> = {
  "/wt/.claude/guardrails.yaml": INVENTORY,
  "/work/scan.json": SCAN,
};
const READ_COMMENTS = [
  "api",
  "repos/o/r/issues/224/comments",
  "--paginate",
  "--slurp",
];
const REASON =
  "gh api read the comments on #224, but the comments carry no author field";

const run = vi.fn();
const writeFile = vi.fn();
const stderr = vi.fn();
const stdout = vi.fn();

function ctx() {
  return contextWith(
    {
      runner: { run },
      fs: {
        readFile: vi.fn(async (path: string) => FILES[path] ?? ""),
        writeFile,
      },
      root: () => Promise.resolve("/wt"),
      cwd: "/work",
      env: {},
      stdout,
      stderr,
    },
    { idea: "224", scan: "scan.json", "false-positives": "0" },
    false,
    "bare-glob",
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(repoOf).mockResolvedValue("o/r");
  vi.mocked(bundleMainRoot).mockResolvedValue("/main");
  vi.mocked(localFlagOn).mockResolvedValue(true);
  vi.mocked(ownerLogin).mockResolvedValue("owner");
  vi.mocked(ownerStopOf).mockResolvedValue({ stopped: false });
  vi.mocked(markerTrustFor).mockResolvedValue({ value: { owner: "owner" } });
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
  vi.mocked(IdeaRepository).mockImplementation(function () {
    return {
      get: async () => ({ number: "224", issue: "224" }),
    } as unknown as IdeaRepository;
  });
  run.mockResolvedValue({
    code: 0,
    stdout: JSON.stringify([
      [{ id: 1, body: "<!-- guardrail-promote: x -->" }],
    ]),
    stderr: "",
  });
});

describe("harness guardrail promote with an unreadable comment author", () => {
  it("exits 1 and says why, naming the comments read to check", async () => {
    expect(await promote.run(ctx())).toBe(1);
    expect(stderr).toHaveBeenLastCalledWith(expect.stringContaining(REASON));
    expect(stderr).toHaveBeenLastCalledWith(
      expect.stringContaining("Run `gh api repos/o/r/issues/224/comments`"),
    );
    expect(stderr).not.toHaveBeenLastCalledWith(
      expect.stringContaining("Check gh auth status"),
    );
  });

  it("posts no comment, records nothing and writes no inventory", async () => {
    await promote.run(ctx());
    expect(run.mock.calls.map(([, args]) => args)).toEqual([READ_COMMENTS]);
    expect(writeFile).not.toHaveBeenCalled();
    expect(stdout).not.toHaveBeenCalled();
  });
});

describe("harness guardrail promote reads the comments of the idea's issue as an address, a number, or text", () => {
  function promoteWithIssue(issue: string) {
    vi.mocked(IdeaRepository).mockImplementation(function () {
      return {
        get: async () => ({ number: "224", issue }),
      } as unknown as IdeaRepository;
    });
    return promote.run(ctx());
  }

  it.each([
    ["an address", "https://github.com/o/r/issues/224"],
    ["a number", "224"],
  ])("reads issue 224 when the idea's issue is %s", async (_name, issue) => {
    await promoteWithIssue(issue);
    expect(run.mock.calls[0]?.[1]).toEqual(READ_COMMENTS);
  });

  it("refuses with the reason when the idea's issue names no number, and posts and writes nothing", async () => {
    expect(await promoteWithIssue("not yet linked")).toBe(1);
    expect(stderr).toHaveBeenLastCalledWith(
      expect.stringContaining(
        '"not yet linked" names no issue number, so its comments cannot be read',
      ),
    );
    expect(run).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });
});
