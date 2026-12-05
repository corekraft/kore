import { beforeEach, describe, expect, it, vi } from "vitest";
import { modeOf, readInventory } from "../guardrail/index.js";
import { linkedIssuesOf } from "../products/index.js";
import {
  applyFactoryBudget,
  factoryBudgetOn,
  factoryShare,
  recordFactoryVerdicts,
} from "../queue/index.js";
import { fakeDeps, type FakeDeps } from "./deps-support.js";
import { recordFactoryTicket } from "./spawn-factory.js";

vi.mock("../queue/index.js", () => ({
  applyFactoryBudget: vi.fn(),
  factoryBudgetOn: vi.fn(),
  factoryShare: vi.fn(),
  recordFactoryVerdicts: vi.fn(),
}));
vi.mock("../guardrail/index.js", () => ({
  modeOf: vi.fn(),
  readInventory: vi.fn(),
}));
vi.mock("../products/index.js", () => ({ linkedIssuesOf: vi.fn() }));
vi.mock("../ledger/index.js", () => ({
  DEFAULT_LEDGER: ".kore/state/ledger.jsonl",
  Ledger: class {},
}));

const ISSUES = [
  { number: 4, labels: [{ name: "product-factory" }] },
  { number: 9, labels: [{ name: "product-other" }] },
];
const SHARE = { inFlight: 2, factory: 1, share: 0.5, limit: 0.3 };

const ok = (stdout: string) => ({ code: 0, stdout, stderr: "" });

let deps: FakeDeps;

function gh(prList: string, issueList = JSON.stringify(ISSUES)): void {
  deps.runner.run.mockImplementation((_cmd: string, args: readonly string[]) =>
    Promise.resolve(args[0] === "issue" ? ok(issueList) : ok(prList)),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  deps = fakeDeps();
  vi.mocked(factoryBudgetOn).mockResolvedValue(true);
  vi.mocked(readInventory).mockResolvedValue({
    guardrails: [{ rule: "factory-budget", mode: "audit" }],
  } as never);
  vi.mocked(modeOf).mockReturnValue("audit");
  vi.mocked(linkedIssuesOf).mockReturnValue([]);
  vi.mocked(factoryShare).mockReturnValue(SHARE);
  vi.mocked(applyFactoryBudget).mockReturnValue({ kept: [], refused: [] });
  vi.mocked(recordFactoryVerdicts).mockResolvedValue(undefined);
  gh("[]");
});

describe("recordFactoryTicket records nothing for a launch it does not evaluate", () => {
  it("skips a writer launched with no idea, and reads nothing", async () => {
    await recordFactoryTicket(deps, "/repo", "writer", undefined);

    expect(factoryBudgetOn).not.toHaveBeenCalled();
    expect(recordFactoryVerdicts).not.toHaveBeenCalled();
  });

  it("skips a role that is not a writer, even with an idea", async () => {
    await recordFactoryTicket(deps, "/repo", "judge", "#4");

    expect(factoryBudgetOn).not.toHaveBeenCalled();
    expect(recordFactoryVerdicts).not.toHaveBeenCalled();
  });

  it("skips the launch while the lane-factory-budget flag is off, and reads no pull request", async () => {
    vi.mocked(factoryBudgetOn).mockResolvedValue(false);

    await recordFactoryTicket(deps, "/repo", "writer", "#4");

    expect(recordFactoryVerdicts).not.toHaveBeenCalled();
    expect(deps.runner.run).not.toHaveBeenCalled();
  });

  it("skips the launch in enforce, which records nothing", async () => {
    vi.mocked(modeOf).mockReturnValue("enforce");

    await recordFactoryTicket(deps, "/repo", "writer", "#4");

    expect(recordFactoryVerdicts).not.toHaveBeenCalled();
  });

  it("skips an idea number that is not an open issue, such as a parent or epic", async () => {
    await recordFactoryTicket(deps, "/repo", "writer", "#77");

    expect(recordFactoryVerdicts).not.toHaveBeenCalled();
  });
});

describe("recordFactoryTicket records the launched ticket's verdict before the launch", () => {
  it("appends a pass for a ticket the budget keeps, and says nothing", async () => {
    await recordFactoryTicket(deps, "/repo", "writer", "#4");

    expect(recordFactoryVerdicts).toHaveBeenCalledWith(
      expect.anything(),
      "2026-01-02T03:04:05.000Z",
      [{ ticket: 4, outcome: "kept" }],
    );
    expect(deps.stderr).not.toHaveBeenCalled();
  });

  it("appends a warning for a ticket the budget would refuse, and prints it", async () => {
    vi.mocked(applyFactoryBudget).mockReturnValue({ kept: [], refused: [4] });

    await recordFactoryTicket(deps, "/repo", "writer", "#4");

    expect(recordFactoryVerdicts).toHaveBeenCalledWith(
      expect.anything(),
      "2026-01-02T03:04:05.000Z",
      [{ ticket: 4, outcome: "refused" }],
    );
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        "#4 is a factory ticket over the factory share limit",
      ),
    );
  });

  it("counts the open pull requests' linked issues into the share, then applies the budget to the launched ticket alone", async () => {
    gh('[{"number":30,"body":"Refs #9"}]');
    vi.mocked(linkedIssuesOf).mockReturnValue([9]);

    await recordFactoryTicket(deps, "/repo", "writer", "#4");

    expect(factoryShare).toHaveBeenCalledWith([
      { number: 9, labels: ["product-other"] },
    ]);
    expect(applyFactoryBudget).toHaveBeenCalledWith(
      [{ number: 4 }],
      new Map([[4, ["product-factory"]]]),
      SHARE,
    );
  });
});

describe("recordFactoryTicket records an unreadable verdict when the read fails, and the launch goes on", () => {
  it("appends an unreadable verdict, never a pass, when the open pull request list fails", async () => {
    deps.runner.run.mockImplementation(
      (_cmd: string, args: readonly string[]) =>
        Promise.resolve(
          args[0] === "issue"
            ? ok(JSON.stringify(ISSUES))
            : { code: 1, stdout: "", stderr: "rate limited" },
        ),
    );

    await recordFactoryTicket(deps, "/repo", "writer", "#4");

    expect(recordFactoryVerdicts).toHaveBeenCalledWith(
      expect.anything(),
      "2026-01-02T03:04:05.000Z",
      [{ ticket: 4, outcome: "unreadable" }],
    );
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining("could not be read"),
    );
  });

  it("appends an unreadable verdict when the open pull request list is at the read cap", async () => {
    gh(
      JSON.stringify(
        Array.from({ length: 200 }, (_, number) => ({ number, body: "" })),
      ),
    );

    await recordFactoryTicket(deps, "/repo", "writer", "#4");

    expect(recordFactoryVerdicts).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      [{ ticket: 4, outcome: "unreadable" }],
    );
  });

  it("appends an unreadable verdict when the issue list is not JSON", async () => {
    gh("[]", "not json");

    await recordFactoryTicket(deps, "/repo", "writer", "#4");

    expect(recordFactoryVerdicts).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      [{ ticket: 4, outcome: "unreadable" }],
    );
  });
});

describe("recordFactoryTicket never stops the launch", () => {
  it("names a rejected ledger event on stderr and returns normally", async () => {
    vi.mocked(recordFactoryVerdicts).mockResolvedValue("label too long");

    await expect(
      recordFactoryTicket(deps, "/repo", "writer", "#4"),
    ).resolves.toBeUndefined();
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining("label too long"),
    );
  });

  it("returns normally, naming the error, when the ledger append throws", async () => {
    vi.mocked(recordFactoryVerdicts).mockRejectedValue(new Error("disk full"));

    await expect(
      recordFactoryTicket(deps, "/repo", "writer", "#4"),
    ).resolves.toBeUndefined();
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining("disk full"),
    );
  });
});
