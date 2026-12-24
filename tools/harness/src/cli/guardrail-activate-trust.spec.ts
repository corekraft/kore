import { beforeEach, describe, expect, it, vi } from "vitest";
import { GuardrailActivate, parseInventory } from "../guardrail/index.js";
import { IdeaRepository } from "../idea/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { activate } from "./guardrail-activate-commands.js";
import { repoOf } from "./judge-shared.js";
import { openLedger } from "./ledger-commands.js";
import { markerTrustFor, ownerLogin } from "./poll-helpers.js";

vi.mock("../guardrail/index.js", () => ({
  GuardrailActivate: vi.fn(),
  GuardrailError: class extends Error {},
  INVENTORY_PATH: ".claude/guardrails.yaml",
  parseInventory: vi.fn(),
  denyList: vi.fn(),
  settingsWithDeny: vi.fn(),
}));
vi.mock("../judge/index.js", () => ({ JudgeError: class extends Error {} }));
vi.mock("../idea/index.js", () => ({
  IdeaRepository: vi.fn(),
  IdeaError: class IdeaError extends Error {},
}));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./judge-shared.js", () => ({ repoOf: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({
  ownerLogin: vi.fn(),
  markerTrustFor: vi.fn(),
}));

const READ = ["api", "repos/o/r/issues/224/comments", "--paginate", "--slurp"];
const PAGES = [
  [
    {
      id: 1,
      body: "from the owner",
      created_at: "t",
      html_url: "https://x/c1",
      user: { login: "junners", type: "User" },
    },
    {
      id: 2,
      body: "from a stranger",
      created_at: "u",
      html_url: "https://x/c2",
      user: { login: "stranger", type: "User" },
    },
    {
      id: 3,
      body: "from the writer",
      created_at: "v",
      html_url: "https://x/c3",
      user: { login: "kore-writer[bot]", type: "Bot" },
    },
  ],
];
const run = vi.fn();
const readFile = vi.fn();
const stderr = vi.fn();
const get = vi.fn();

function ctx() {
  return contextWith(
    {
      runner: { run },
      fs: { readFile, writeFile: vi.fn() },
      clock: { now: () => new Date("2026-01-02T03:04:05.000Z") },
      root: () => Promise.resolve("/repo"),
      cwd: "/work",
      stdout: vi.fn(),
      stderr,
    },
    { to: "enforce", idea: "224" },
    false,
    "bare-glob",
  );
}

async function ports() {
  await activate.run(ctx());
  const [given] = vi.mocked(GuardrailActivate).mock.calls;
  return given?.[0] as unknown as { comments(issue: string): Promise<unknown> };
}

beforeEach(() => {
  vi.resetAllMocks();
  readFile.mockResolvedValue("TEXT");
  vi.mocked(parseInventory).mockReturnValue({ guardrails: [] });
  vi.mocked(repoOf).mockResolvedValue("o/r");
  vi.mocked(ownerLogin).mockResolvedValue("junners");
  vi.mocked(markerTrustFor).mockResolvedValue({ value: { owner: "junners" } });
  vi.mocked(IdeaRepository).mockImplementation(function () {
    return { get } as unknown as IdeaRepository;
  });
  vi.mocked(GuardrailActivate).mockImplementation(function () {
    const activateUnit = vi.fn(async () => ({
      rule: "bare-glob",
      from: "audit",
      to: "enforce",
      idea: "0224",
      issue: "224",
      activated: true,
    }));
    return { activate: activateUnit } as unknown as GuardrailActivate;
  });
  get.mockResolvedValue({
    number: "0224",
    title: "t",
    path: "p",
    issue: "224",
  });
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
  run.mockResolvedValue({ code: 0, stdout: JSON.stringify(PAGES), stderr: "" });
});

describe("guardrail activate comments with marker-known-authors on", () => {
  it("keeps only the comments of trusted accounts, read through the REST comments read", async () => {
    expect(await (await ports()).comments("224")).toEqual([
      {
        body: "from the owner",
        createdAt: "t",
        author: "junners",
        url: "https://x/c1",
      },
      {
        body: "from the writer",
        createdAt: "v",
        author: "kore-writer[bot]",
        url: "https://x/c3",
      },
    ]);
    expect(run.mock.calls).toEqual([["gh", READ]]);
  });

  it("refuses with the reason when a comment carries no author, so no author counts as known", async () => {
    run.mockResolvedValue({
      code: 0,
      stdout: JSON.stringify([[{ id: 1, body: "x" }]]),
      stderr: "",
    });
    await expect((await ports()).comments("224")).rejects.toThrow(
      "the comments carry no author field",
    );
  });

  it("exits 1 at the command, naming the comments read to check and no gh login", async () => {
    run.mockResolvedValue({
      code: 0,
      stdout: JSON.stringify([[{ id: 1, body: "x" }]]),
      stderr: "",
    });
    vi.mocked(GuardrailActivate).mockImplementation(function (given) {
      return {
        activate: async () => {
          await given.comments?.("224");
          return {};
        },
      } as unknown as GuardrailActivate;
    });

    expect(await activate.run(ctx())).toBe(1);
    expect(stderr).toHaveBeenLastCalledWith(
      expect.stringContaining(
        "gh api read the comments on #224, but the comments carry no author field",
      ),
    );
    expect(stderr).toHaveBeenLastCalledWith(
      expect.stringContaining("Run `gh api repos/o/r/issues/224/comments`"),
    );
    expect(stderr).not.toHaveBeenLastCalledWith(
      expect.stringContaining("Check gh auth status"),
    );
  });

  it("refuses before the approval is read when the trust has no ownerLogin", async () => {
    vi.mocked(markerTrustFor).mockResolvedValue({ error: "NO_OWNER" });
    expect(await activate.run(ctx())).toBe(1);
    expect(stderr.mock.calls).toEqual([["NO_OWNER\n"]]);
    expect(run).not.toHaveBeenCalled();
    expect(GuardrailActivate).not.toHaveBeenCalled();
  });
});

describe("guardrail activate comments with marker-known-authors off", () => {
  it("keeps every comment, read through gh issue view as before", async () => {
    vi.mocked(markerTrustFor).mockResolvedValue({ value: undefined });
    run.mockResolvedValue({
      code: 0,
      stdout: JSON.stringify({
        comments: [
          { body: "b", createdAt: "t", author: { login: "stranger" } },
        ],
      }),
      stderr: "",
    });
    expect(await (await ports()).comments("224")).toEqual([
      { body: "b", createdAt: "t", author: "stranger" },
    ]);
    expect(run.mock.calls).toEqual([
      [
        "gh",
        ["issue", "view", "224", "--repo", "o/r", "--json", "comments,labels"],
        { cwd: "/repo" },
      ],
    ]);
  });
});

describe("guardrail activate reads the comments of the idea's issue as an address, a number, or text", () => {
  function readsIssue(issue: string) {
    vi.mocked(GuardrailActivate).mockImplementation(function (given) {
      return {
        activate: async () => {
          await given.comments?.(issue);
          return {};
        },
      } as unknown as GuardrailActivate;
    });
    return activate.run(ctx());
  }

  it.each([
    ["an address", "https://github.com/o/r/issues/224"],
    ["a number", "224"],
  ])("reads issue 224 when the idea's issue is %s", async (_name, issue) => {
    await readsIssue(issue);
    expect(run.mock.calls[0]?.[1]).toEqual(READ);
  });

  it("refuses with the reason when the idea's issue names no number, and reads nothing", async () => {
    expect(await readsIssue("not yet linked")).toBe(1);
    expect(stderr).toHaveBeenLastCalledWith(
      expect.stringContaining(
        '"not yet linked" names no issue number, so its comments cannot be read',
      ),
    );
    expect(run).not.toHaveBeenCalled();
  });
});
