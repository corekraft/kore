import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { fakeDeps, type FakeDeps } from "./deps-support.js";
import { admit } from "./spawn-hc-admit.js";
import { judgeConflictRefusal } from "./spawn-hc-gate.js";
import { checkRequest } from "./spawn-check.js";
import { resolveParent } from "./spawn-hc-parent.js";
import { reserve } from "./spawn-hc-place.js";

vi.mock("./backend.js", () => ({ terminalsFor: vi.fn(() => ({})) }));
vi.mock("./spawn-check.js", () => ({ checkRequest: vi.fn() }));
vi.mock("./spawn-hc-parent.js", () => ({ resolveParent: vi.fn() }));
vi.mock("./spawn-hc-place.js", () => ({ reserve: vi.fn() }));
vi.mock("./spawn-hc-gate.js", () => ({
  emptyFlag: vi.fn(() => undefined),
  groupRefusal: vi.fn(() => undefined),
  leaseRefusal: vi.fn(() => Promise.resolve(undefined)),
  judgeConflictRefusal: vi.fn(),
  judgeQueueRefusal: vi.fn(() => Promise.resolve(undefined)),
}));

let deps: FakeDeps;
let context: CommandContext;

beforeEach(() => {
  vi.clearAllMocks();
  deps = fakeDeps();
  context = {
    deps,
    options: { role: "judge", name: "pr7-judge", pr: "7" },
  } as unknown as CommandContext;
  vi.mocked(checkRequest).mockResolvedValue({
    values: {
      role: "judge",
      name: "pr7-judge",
      brief: "Judge the pull request.",
      model: "claude-sonnet-5-5",
      effort: "high",
    },
    timeoutMs: 60_000,
    tier: { tierSource: "definition" },
  });
  vi.mocked(resolveParent).mockResolvedValue({
    parent: "t1",
    delivery: false,
  });
  vi.mocked(reserve).mockResolvedValue({
    registry: {} as never,
    cwd: "/repo",
    main: "/main",
  });
});

describe("session spawn admits a judge only when its pull request does not conflict", () => {
  it("refuses with the conflict refusal and reserves no session when the pull request conflicts", async () => {
    vi.mocked(judgeConflictRefusal).mockResolvedValue({
      error: "The branch conflicts with main.",
      code: 1,
    });

    expect(await admit(context)).toEqual({
      error: "The branch conflicts with main.",
      code: 1,
    });
    expect(resolveParent).not.toHaveBeenCalled();
    expect(reserve).not.toHaveBeenCalled();
  });

  it("checks the judge's pull request named by --pr", async () => {
    vi.mocked(judgeConflictRefusal).mockResolvedValue(undefined);

    await admit(context);

    expect(judgeConflictRefusal).toHaveBeenCalledExactlyOnceWith(
      deps,
      "judge",
      "7",
    );
  });

  it("admits the request and reserves its session when no pull request conflicts", async () => {
    vi.mocked(judgeConflictRefusal).mockResolvedValue(undefined);

    const admitted = await admit(context);

    expect(admitted).not.toHaveProperty("error");
    expect(reserve).toHaveBeenCalledOnce();
  });
});
