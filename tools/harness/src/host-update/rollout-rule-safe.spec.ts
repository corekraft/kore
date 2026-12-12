import { beforeEach, describe, expect, it, vi } from "vitest";
import { provenanceReasons, runReasons } from "./accept-rule.js";
import { commit } from "./accept-rule-support.js";
import { JUDGE_APP } from "./allowlist.js";
import { judgeRollout, type RolloutInput } from "./rollout-rule.js";

vi.mock("./accept-rule.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./accept-rule.js")>()),
  provenanceReasons: vi.fn(),
  runReasons: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(provenanceReasons).mockReturnValue([]);
  vi.mocked(runReasons).mockReturnValue([]);
});

const input = (overrides: Partial<RolloutInput> = {}): RolloutInput => ({
  commits: [],
  judge: JUDGE_APP,
  hostChanges: [],
  chartChanges: [],
  ...overrides,
});

const UNREAD = ["a file we could not read"];

describe("judgeRollout, a range with no commit to read", () => {
  it("holds the head for a host change when each commit is already accepted", () => {
    const verdict = judgeRollout(
      input({
        accepted: "h",
        head: "h",
        hostChanges: ["infra/hosts/vps/roles/base/files/sysctl.conf"],
      }),
    );
    expect(verdict.verdict).toBe("hold");
    expect(verdict.commits).toStrictEqual([
      {
        sha: "h",
        verdict: "hold",
        reasons: [
          "the host does not have these changes yet: infra/hosts/vps/roles/base/files/sysctl.conf",
        ],
      },
    ]);
  });

  it("accepts the accepted head with no head change", () => {
    const verdict = judgeRollout(input({ accepted: "h", head: "h" }));
    expect(verdict).toStrictEqual({
      verdict: "skip",
      head: "h",
      commits: [],
      safeThrough: "h",
    });
  });
});

describe("judgeRollout, the commit through which a rollout is safe", () => {
  it("gives the last commit before the first commit that is held or not read", () => {
    const verdict = judgeRollout(
      input({
        accepted: "x",
        commits: [commit("a"), commit("b", { unread: UNREAD }), commit("c")],
      }),
    );
    expect(verdict.safeThrough).toBe("a");
  });

  it("gives the accepted commit when the first commit is held", () => {
    const verdict = judgeRollout(
      input({
        accepted: "x",
        commits: [commit("a", { unread: UNREAD })],
      }),
    );
    expect(verdict.safeThrough).toBe("x");
  });

  it("gives no commit when the first commit is held and nothing is accepted", () => {
    const verdict = judgeRollout(
      input({
        commits: [commit("a", { unread: UNREAD })],
      }),
    );
    expect(verdict.safeThrough).toBeUndefined();
  });

  it("gives the head as safe when no commit is held, and a head hold does not move it", () => {
    const verdict = judgeRollout(
      input({
        commits: [commit("a")],
        chartChanges: ["infra/charts/kore/Chart.yaml"],
      }),
    );
    expect(verdict.verdict).toBe("hold");
    expect(verdict.safeThrough).toBe("a");
  });
});
