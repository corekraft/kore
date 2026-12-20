import { beforeEach, describe, expect, it, vi } from "vitest";
import { modeOf, readInventory } from "../guardrail/index.js";
import { linkedIssuesOf } from "../products/index.js";
import {
  applyFactoryBudget,
  factoryBudgetOn,
  recordFactoryVerdicts,
} from "../queue/index.js";
import { fakeDeps, type FakeDeps } from "./deps-support.js";
import { answerGh, graphqlOf, numbersIn } from "./spawn-factory-gh-support.js";
import { recordFactoryTicket, type ShareOf } from "./spawn-factory.js";

vi.mock("../queue/index.js", () => ({
  applyFactoryBudget: vi.fn(),
  factoryBudgetOn: vi.fn(),
  recordFactoryVerdicts: vi.fn(),
}));
vi.mock("../flag/index.js", () => ({ FlagError: class extends Error {} }));
vi.mock("../guardrail/index.js", () => ({
  GuardrailError: class extends Error {},
  modeOf: vi.fn(),
  readInventory: vi.fn(),
}));
vi.mock("../products/index.js", () => ({ linkedIssuesOf: vi.fn() }));
vi.mock("../ledger/index.js", () => ({
  DEFAULT_LEDGER: ".kore/state/ledger.jsonl",
  Ledger: class {},
}));

const SHARE = { inFlight: 2, factory: 1, share: 0.5, limit: 0.3 };
const shareOf = vi.fn<ShareOf>();
const UNRESOLVED = "stays unresolved, and a later record cannot repair it";
const UNRECORDED = "stays unrecorded, and a later record cannot repair it";
const NEXT_SPAWN = "the next spawn of a writer records its own verdict.";

const errno = (code: string) =>
  Object.assign(new Error(code), { code, errno: -2, syscall: "open" });

const warnings = (fake: FakeDeps): string =>
  fake.stderr.mock.calls.map(([line]) => line).join("");

let deps: FakeDeps;

beforeEach(() => {
  vi.resetAllMocks();
  deps = fakeDeps();
  vi.mocked(factoryBudgetOn).mockResolvedValue(true);
  vi.mocked(readInventory).mockResolvedValue({
    guardrails: [{ rule: "factory-budget", mode: "audit" }],
  } as never);
  vi.mocked(modeOf).mockReturnValue("audit");
  vi.mocked(linkedIssuesOf).mockImplementation(numbersIn);
  shareOf.mockReturnValue(SHARE);
  vi.mocked(applyFactoryBudget).mockReturnValue({ kept: [], refused: [] });
  vi.mocked(recordFactoryVerdicts).mockResolvedValue(undefined);
  answerGh(deps);
});

describe("recordFactoryTicket records nothing for a launch it does not evaluate", () => {
  it("skips a writer launched with no idea, and reads nothing", async () => {
    await recordFactoryTicket(deps, "/repo", "writer", undefined, shareOf);

    expect(factoryBudgetOn).not.toHaveBeenCalled();
    expect(recordFactoryVerdicts).not.toHaveBeenCalled();
  });

  it("skips a role that is not a writer, even with an idea", async () => {
    await recordFactoryTicket(deps, "/repo", "judge", "#4", shareOf);

    expect(factoryBudgetOn).not.toHaveBeenCalled();
    expect(recordFactoryVerdicts).not.toHaveBeenCalled();
  });

  it("skips the launch while the lane-factory-budget flag is off, and reads no pull request", async () => {
    vi.mocked(factoryBudgetOn).mockResolvedValue(false);

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(recordFactoryVerdicts).not.toHaveBeenCalled();
    expect(deps.runner.run).not.toHaveBeenCalled();
  });

  it("skips the launch in enforce, which records nothing", async () => {
    vi.mocked(modeOf).mockReturnValue("enforce");

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(recordFactoryVerdicts).not.toHaveBeenCalled();
  });

  it("skips an idea number that is not an open issue, such as a parent or epic", async () => {
    answerGh(deps, {
      graphql: graphqlOf({ 77: { state: "CLOSED", labels: [] } }),
    });

    await recordFactoryTicket(deps, "/repo", "writer", "#77", shareOf);

    expect(recordFactoryVerdicts).not.toHaveBeenCalled();
  });
});

describe("recordFactoryTicket records the launched ticket's verdict before the launch", () => {
  it("appends a pass for a ticket the budget keeps, and says nothing", async () => {
    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(recordFactoryVerdicts).toHaveBeenCalledWith(
      expect.anything(),
      "2026-01-02T03:04:05.000Z",
      [{ ticket: 4, outcome: "kept" }],
      "spawn",
    );
    expect(deps.stderr).not.toHaveBeenCalled();
  });

  it("appends a warning for a ticket the budget would refuse, and prints it", async () => {
    vi.mocked(applyFactoryBudget).mockReturnValue({ kept: [], refused: [4] });

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(recordFactoryVerdicts).toHaveBeenCalledWith(
      expect.anything(),
      "2026-01-02T03:04:05.000Z",
      [{ ticket: 4, outcome: "refused" }],
      "spawn",
    );
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        "#4 is a factory ticket over the factory share limit",
      ),
    );
  });
});

describe("recordFactoryTicket never stops the launch", () => {
  it("names a rejected ledger event on stderr and returns normally", async () => {
    vi.mocked(recordFactoryVerdicts).mockResolvedValue("label too long");

    await expect(
      recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf),
    ).resolves.toBeUndefined();
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining("label too long"),
    );
  });

  it("returns normally, naming the error and a fix, when the ledger file cannot be written", async () => {
    vi.mocked(recordFactoryVerdicts).mockRejectedValue(errno("ENOSPC"));

    await expect(
      recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf),
    ).resolves.toBeUndefined();
    expect(warnings(deps)).toContain("ENOSPC");
    expect(warnings(deps)).toContain(UNRECORDED);
    expect(warnings(deps)).toContain(NEXT_SPAWN);
  });

  it("names the fix when the ledger rejects the event, and never a rerun of session spawn", async () => {
    vi.mocked(recordFactoryVerdicts).mockResolvedValue("label too long");

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(warnings(deps)).toContain("label too long");
    expect(warnings(deps)).toContain(UNRECORDED);
    expect(warnings(deps)).toContain(NEXT_SPAWN);
    expect(warnings(deps)).not.toContain("session spawn");
  });

  it("rethrows a programming error from the ledger append, and does not hide it", async () => {
    vi.mocked(recordFactoryVerdicts).mockRejectedValue(new TypeError("boom"));

    await expect(
      recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf),
    ).rejects.toThrow(TypeError);
  });
});

describe("recordFactoryTicket names a fix that fits the cause, never a rerun of session spawn", () => {
  it("points a failed gh read at its auth and network, and says this launch's verdict stays unresolved", async () => {
    answerGh(deps, { pullsCode: 1 });

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(warnings(deps)).toContain("gh auth status");
    expect(warnings(deps)).toContain(UNRESOLVED);
    expect(warnings(deps)).toContain(NEXT_SPAWN);
    expect(warnings(deps)).not.toContain("session spawn");
  });

  it("points output that is not JSON at the gh command to run by hand, never at gh auth status", async () => {
    answerGh(deps, { pulls: "not json" });

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(warnings(deps)).toContain("not a JSON list");
    expect(warnings(deps)).toContain(
      "`gh api repos/{owner}/{repo}/pulls?state=open&per_page=100 --paginate --slurp` by hand",
    );
    expect(warnings(deps)).not.toContain("gh auth status");
    expect(warnings(deps)).not.toContain("session spawn");
  });

  it("points a refused factory ticket at the share that would clear it, never at a rerun", async () => {
    vi.mocked(applyFactoryBudget).mockReturnValue({ kept: [], refused: [4] });

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(warnings(deps)).toContain("harness queue lanes-ready <lane>");
    expect(warnings(deps)).not.toContain("session spawn");
  });
});
