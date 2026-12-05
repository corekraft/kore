import { beforeEach, describe, expect, it, vi } from "vitest";
import { GuardrailError, modeOf, readInventory } from "../guardrail/index.js";
import { FlagError } from "../flag/index.js";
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

const ISSUES = [
  { number: 4, labels: [{ name: "product-factory" }] },
  { number: 9, labels: [{ name: "product-other" }] },
];
const SHARE = { inFlight: 2, factory: 1, share: 0.5, limit: 0.3 };
const shareOf = vi.fn<ShareOf>();

const ok = (stdout: string) => ({ code: 0, stdout, stderr: "" });

const errno = (code: string) =>
  Object.assign(new Error(code), { code, errno: -2, syscall: "open" });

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

describe("recordFactoryTicket rethrows what it does not expect, and records an expected read failure as unreadable", () => {
  it("rethrows a programming error from the inventory read, and records nothing", async () => {
    vi.mocked(readInventory).mockRejectedValue(new TypeError("cannot read"));

    await expect(
      recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf),
    ).rejects.toThrow(TypeError);
    expect(recordFactoryVerdicts).not.toHaveBeenCalled();
  });

  it("rethrows a Node argument error that carries a code, since it is not a system error", async () => {
    vi.mocked(readInventory).mockRejectedValue(
      Object.assign(new TypeError("bad argument"), {
        code: "ERR_INVALID_ARG_TYPE",
      }),
    );

    await expect(
      recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf),
    ).rejects.toThrow("bad argument");
    expect(recordFactoryVerdicts).not.toHaveBeenCalled();
  });

  it("records unreadable and lets the launch go on when the local flag overlay is unreadable", async () => {
    vi.mocked(factoryBudgetOn).mockRejectedValue(
      new FlagError("the local overlay is malformed"),
    );

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(recordFactoryVerdicts).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      [{ ticket: 4, outcome: "unreadable" }],
      "spawn",
    );
    expect(applyFactoryBudget).not.toHaveBeenCalled();
    expect(warnings(deps)).toContain("the local overlay is malformed");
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
