import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { environments, readOverlay } from "../flag/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { FakeTerminals } from "../terminal/index.js";
import { asRegistry, fakeRegistry } from "./deps-support.js";
import { FAILED } from "./output.js";
import { admitAndRecord } from "./spawn-hc-admit-record.js";
import { recordFactoryTicket } from "./spawn-factory.js";
import { admit, type Admitted } from "./spawn-hc-admit.js";

vi.mock("./spawn-factory.js", () => ({ recordFactoryTicket: vi.fn() }));
vi.mock("./spawn-hc-admit.js", () => ({ admit: vi.fn() }));
vi.mock("../flag/index.js", async (original) => ({
  ...(await original<typeof import("../flag/index.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));
vi.mock("../runtime/index.js", async (original) => ({
  ...(await original<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
}));

const deps = {
  stderr: vi.fn(),
  root: vi.fn(),
  runner: { run: vi.fn() },
  env: {},
};
const context = {
  deps,
  options: { role: "writer" },
} as unknown as CommandContext;

const ADMITTED: Admitted = {
  requested: {
    values: {
      role: "writer",
      name: "writer-1",
      brief: "Write it.",
      model: "claude-sonnet-5-5",
      effort: "high",
    },
    timeoutMs: 60_000,
    tier: { tierSource: "definition" },
    idea: "#4",
  },
  parent: { parent: "t1", delivery: false },
  terminals: new FakeTerminals(),
  reserved: {
    registry: asRegistry(fakeRegistry()),
    cwd: "/repo",
    main: "/main",
  },
};

function answerBundle(git: string, gh = "0\n") {
  deps.runner.run.mockImplementation((command: string) =>
    Promise.resolve({
      code: 0,
      stdout: command === "git" ? git : gh,
      stderr: "",
    }),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("__HARNESS_COMMIT__", "abc1234");
  deps.root.mockResolvedValue("/repo");
  answerBundle("");
  vi.mocked(environments).mockResolvedValue([]);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const shareOf = vi.fn();

describe("admitAndRecord records the launched ticket only after every admission check passed", () => {
  it("records the writer's ticket for an admitted launch, and hands back the admission", async () => {
    vi.mocked(admit).mockResolvedValue(ADMITTED);

    expect(await admitAndRecord(context, shareOf)).toBe(ADMITTED);
    expect(recordFactoryTicket).toHaveBeenCalledWith(
      deps,
      "/main",
      "writer",
      "#4",
      shareOf,
    );
  });

  it("records nothing when admission refuses the launch, and hands back the refusal", async () => {
    const refusal = { error: "a writer needs --worktree", code: 2 };
    vi.mocked(admit).mockResolvedValue(refusal);

    expect(await admitAndRecord(context, shareOf)).toBe(refusal);
    expect(recordFactoryTicket).not.toHaveBeenCalled();
  });
});

describe("admitAndRecord checks the bundle before admission, so a stale bundle launches nothing", () => {
  it("hands back the refusal with the fix, admits no launch and records no ticket", async () => {
    answerBundle("tools/harness/src/judge/freshness.ts\n");
    vi.mocked(admit).mockResolvedValue(ADMITTED);

    expect(await admitAndRecord(context, shareOf)).toEqual({
      error: expect.stringContaining("run `mise run harness-build`"),
      code: FAILED,
    });
    expect(admit).not.toHaveBeenCalled();
    expect(recordFactoryTicket).not.toHaveBeenCalled();
  });

  it("admits a launch from a bundle that matches its sources, as before", async () => {
    vi.mocked(admit).mockResolvedValue(ADMITTED);

    expect(await admitAndRecord(context, shareOf)).toBe(ADMITTED);
    expect(recordFactoryTicket).toHaveBeenCalledWith(
      deps,
      "/main",
      "writer",
      "#4",
      shareOf,
    );
  });
});

const FLAG_ON = {
  features: { "spawn-bundle-merge-base": true },
} as unknown as Awaited<ReturnType<typeof readOverlay>>;

function gitFor(command: string): string {
  if (command === "merge-base HEAD origin/main") {
    return "9f8e7d6c5b4a3210\n";
  }
  if (
    command === "diff --name-only 9f8e7d6c5b4a3210 HEAD -- .claude .mcp.json"
  ) {
    return ".claude/skills/review/SKILL.md\n";
  }
  return "";
}

describe("admitAndRecord gives the Reviewer's role to the hold, which refuses before any admission", () => {
  it("holds a principles-review whose head changes a definition, with the flag on, and admits nothing", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(bundleMainRoot).mockResolvedValue("/main");
    vi.mocked(readOverlay).mockResolvedValue(FLAG_ON);
    deps.runner.run.mockImplementation(
      (command: string, args: readonly string[]) =>
        Promise.resolve({
          code: 0,
          stdout: command === "git" ? gitFor(args.join(" ")) : "0\n",
          stderr: "",
        }),
    );
    const reviewer = {
      ...context,
      options: { role: "principles-review" },
    } as unknown as CommandContext;

    expect(await admitAndRecord(reviewer, shareOf)).toEqual({
      error: expect.stringContaining("so hold this head"),
      code: FAILED,
    });
    expect(admit).not.toHaveBeenCalled();
    expect(recordFactoryTicket).not.toHaveBeenCalled();
  });
});
