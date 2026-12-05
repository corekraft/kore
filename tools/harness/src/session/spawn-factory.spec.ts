import { beforeEach, describe, expect, it, vi } from "vitest";
import { GuardrailError, modeOf, readInventory } from "../guardrail/index.js";
import { linkedIssuesOf } from "../products/index.js";
import {
  applyFactoryBudget,
  factoryBudgetOn,
  recordFactoryVerdicts,
} from "../queue/index.js";
import { fakeDeps, type FakeDeps } from "./deps-support.js";
import { recordFactoryTicket, type ShareOf } from "./spawn-factory.js";

vi.mock("../queue/index.js", () => ({
  applyFactoryBudget: vi.fn(),
  factoryBudgetOn: vi.fn(),
  recordFactoryVerdicts: vi.fn(),
}));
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

const ISSUES = [
  { number: 4, labels: [{ name: "product-factory" }] },
  { number: 9, labels: [{ name: "product-other" }] },
];
const SHARE = { inFlight: 2, factory: 1, share: 0.5, limit: 0.3 };
const shareOf = vi.fn<ShareOf>();

const ok = (stdout: string) => ({ code: 0, stdout, stderr: "" });

const errno = (code: string) => Object.assign(new Error(code), { code });

const warnings = (fake: FakeDeps): string =>
  fake.stderr.mock.calls.map(([line]) => line).join("");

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
  shareOf.mockReturnValue(SHARE);
  vi.mocked(applyFactoryBudget).mockReturnValue({ kept: [], refused: [] });
  vi.mocked(recordFactoryVerdicts).mockResolvedValue(undefined);
  gh("[]");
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

  it("counts the open pull requests' linked issues into the share, then applies the budget to the launched ticket alone", async () => {
    gh('[{"number":30,"body":"Refs #9"}]');
    vi.mocked(linkedIssuesOf).mockReturnValue([9]);

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(shareOf).toHaveBeenCalledWith([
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

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(recordFactoryVerdicts).toHaveBeenCalledWith(
      expect.anything(),
      "2026-01-02T03:04:05.000Z",
      [{ ticket: 4, outcome: "unreadable" }],
      "spawn",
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

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(recordFactoryVerdicts).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      [{ ticket: 4, outcome: "unreadable" }],
      "spawn",
    );
  });

  it("appends an unreadable verdict when the issue list is not JSON", async () => {
    gh("[]", "not json");

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(recordFactoryVerdicts).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      [{ ticket: 4, outcome: "unreadable" }],
      "spawn",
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
    expect(warnings(deps)).toContain(
      "harness queue lanes-ready <lane> --record",
    );
  });

  it("names the fix when the ledger rejects the event, and never a rerun of session spawn", async () => {
    vi.mocked(recordFactoryVerdicts).mockResolvedValue("label too long");

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(warnings(deps)).toContain("label too long");
    expect(warnings(deps)).toContain(
      "harness queue lanes-ready <lane> --record",
    );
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
  it("points a failed gh read at its auth and network, and at recording the verdict again", async () => {
    deps.runner.run.mockImplementation(
      (_cmd: string, args: readonly string[]) =>
        Promise.resolve(
          args[0] === "issue"
            ? ok(JSON.stringify(ISSUES))
            : { code: 1, stdout: "", stderr: "rate limited" },
        ),
    );

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(warnings(deps)).toContain("gh auth status");
    expect(warnings(deps)).toContain(
      "harness queue lanes-ready <lane> --record",
    );
    expect(warnings(deps)).not.toContain("session spawn");
  });

  it("points a read at the cap at the open work to close, never at gh auth status", async () => {
    gh(
      JSON.stringify(
        Array.from({ length: 200 }, (_, number) => ({ number, body: "" })),
      ),
    );

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(warnings(deps)).toContain("open pull requests");
    expect(warnings(deps)).toContain(
      "harness queue lanes-ready <lane> --record",
    );
    expect(warnings(deps)).not.toContain("gh auth status");
    expect(warnings(deps)).not.toContain("session spawn");
  });

  it("points output that is not JSON at the gh command to run by hand, never at gh auth status", async () => {
    gh("[]", "not json");

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(warnings(deps)).toContain("not a JSON list");
    expect(warnings(deps)).toContain("by hand");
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

describe("recordFactoryTicket rethrows what it does not expect, and records an expected read failure as unreadable", () => {
  it("rethrows a programming error from the inventory read, and records nothing", async () => {
    vi.mocked(readInventory).mockRejectedValue(new TypeError("cannot read"));

    await expect(
      recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf),
    ).rejects.toThrow(TypeError);
    expect(recordFactoryVerdicts).not.toHaveBeenCalled();
  });

  it("records unreadable, never refused, when the guardrail inventory is unreadable", async () => {
    vi.mocked(readInventory).mockRejectedValue(
      new GuardrailError("inventory is missing"),
    );

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(recordFactoryVerdicts).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      [{ ticket: 4, outcome: "unreadable" }],
      "spawn",
    );
    expect(applyFactoryBudget).not.toHaveBeenCalled();
    expect(warnings(deps)).toContain("guardrail inventory");
  });

  it("records unreadable, never refused, when the inventory cannot be read from disk", async () => {
    vi.mocked(readInventory).mockRejectedValue(errno("EACCES"));

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(recordFactoryVerdicts).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      [{ ticket: 4, outcome: "unreadable" }],
      "spawn",
    );
    expect(warnings(deps)).not.toContain("session spawn");
  });
});
