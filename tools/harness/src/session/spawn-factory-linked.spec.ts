import { beforeEach, describe, expect, it, vi } from "vitest";
import { modeOf, readInventory } from "../guardrail/index.js";
import { linkedIssuesOf } from "../products/index.js";
import {
  applyFactoryBudget,
  factoryBudgetOn,
  recordFactoryVerdicts,
} from "../queue/index.js";
import { fakeDeps, type FakeDeps } from "./deps-support.js";
import {
  answerGh,
  graphqlOf,
  numbersIn,
  PULLS_PATH,
} from "./spawn-factory-gh-support.js";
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

describe("recordFactoryTicket resolves a verdict with many open issues, and lists none of them", () => {
  it("resolves a verdict with 1269 open issues and 3 linked ones", async () => {
    answerGh(deps, {
      pulls: JSON.stringify([
        [{ number: 30, body: "Refs #9" }],
        [{ number: 31, body: "Refs #12 and #20" }],
      ]),
      graphql: graphqlOf({
        4: { state: "OPEN", labels: ["product-factory"] },
        9: { state: "OPEN", labels: ["product-other"] },
        12: { state: "OPEN", labels: ["product-factory"] },
        20: { state: "OPEN", labels: [] },
      }),
    });

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(recordFactoryVerdicts).toHaveBeenCalledWith(
      expect.anything(),
      "2026-01-02T03:04:05.000Z",
      [{ ticket: 4, outcome: "kept" }],
      "spawn",
    );
  });

  it("reads the pull request pages, then the labels of the ticket and the linked issues by number, in one GraphQL query", async () => {
    answerGh(deps, {
      pulls: JSON.stringify([[{ number: 30, body: "Refs #9" }]]),
      graphql: graphqlOf({
        4: { state: "OPEN", labels: ["product-factory"] },
        9: { state: "OPEN", labels: ["product-other"] },
      }),
    });

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(deps.runner.run.mock.calls).toEqual([
      ["gh", ["api", PULLS_PATH, "--paginate", "--slurp"], { cwd: "/repo" }],
      [
        "gh",
        [
          "api",
          "graphql",
          "-F",
          "owner={owner}",
          "-F",
          "name={repo}",
          "-f",
          expect.stringMatching(
            /^query=query\(\$owner: String!, \$name: String!\) \{ repository\(owner: \$owner, name: \$name\) \{ i9: issue\(number: 9\) \{ .*\} i4: issue\(number: 4\) \{ .*\} \} \}$/,
          ),
        ],
        { cwd: "/repo" },
      ],
    ]);
  });
});

describe("recordFactoryTicket reads every page of the pull request list", () => {
  it("gives the same verdict for a pull request list of two pages as for one page", async () => {
    const filler = Array.from({ length: 100 }, (_, index) => ({
      number: index + 100,
      body: "",
    }));
    answerGh(deps, {
      pulls: JSON.stringify([filler, [{ number: 31, body: "Refs #9" }]]),
      graphql: graphqlOf({
        4: { state: "OPEN", labels: ["product-factory"] },
        9: { state: "OPEN", labels: ["product-other"] },
      }),
    });

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(shareOf).toHaveBeenCalledWith([
      { number: 9, labels: ["product-other"] },
    ]);
    expect(recordFactoryVerdicts).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      [{ ticket: 4, outcome: "kept" }],
      "spawn",
    );
  });

  it("never tells a person to close or merge issues, even for a long list of pull requests", async () => {
    answerGh(deps, {
      pulls: JSON.stringify([
        Array.from({ length: 1000 }, (_, number) => ({ number, body: "" })),
      ]),
    });

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(warnings(deps)).not.toMatch(/close or merge/i);
    expect(recordFactoryVerdicts).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      [{ ticket: 4, outcome: "kept" }],
      "spawn",
    );
  });
});

describe("recordFactoryTicket counts only the open linked issues into the share", () => {
  it("counts into the share only the linked issues that are open, and skips a linked number that is not an issue", async () => {
    answerGh(deps, {
      pulls: JSON.stringify([[{ number: 30, body: "Refs #9 #13 #21" }]]),
      graphql: graphqlOf({
        4: { state: "OPEN", labels: ["product-factory"] },
        9: { state: "OPEN", labels: ["product-other"] },
        13: { state: "CLOSED", labels: ["product-other"] },
        21: null,
      }),
    });

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(shareOf).toHaveBeenCalledWith([
      { number: 9, labels: ["product-other"] },
    ]);
    expect(recordFactoryVerdicts).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      [{ ticket: 4, outcome: "kept" }],
      "spawn",
    );
  });

  it("applies the budget to the launched ticket alone, with its labels", async () => {
    answerGh(deps, {
      pulls: JSON.stringify([[{ number: 30, body: "Refs #9" }]]),
      graphql: graphqlOf({
        4: { state: "OPEN", labels: ["product-factory"] },
        9: { state: "OPEN", labels: ["product-other"] },
      }),
    });

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(applyFactoryBudget).toHaveBeenCalledWith(
      [{ number: 4 }],
      new Map([[4, ["product-factory"]]]),
      SHARE,
    );
  });

  it("skips the launch's verdict when the ticket is not an open issue", async () => {
    answerGh(deps, {
      pulls: JSON.stringify([[{ number: 30, body: "Refs #9" }]]),
      graphql: graphqlOf({
        4: { state: "CLOSED", labels: ["product-factory"] },
        9: { state: "OPEN", labels: [] },
      }),
    });

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(recordFactoryVerdicts).not.toHaveBeenCalled();
  });
});

describe("recordFactoryTicket records an unreadable verdict when a read of the linked issues fails", () => {
  it("appends an unreadable verdict, never a pass, when the pull request list fails", async () => {
    answerGh(deps, { pullsCode: 1, pulls: "rate limited" });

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

  it("appends an unreadable verdict when the GraphQL read fails with an error that is not a missing issue", async () => {
    answerGh(deps, {
      graphqlCode: 1,
      graphql: graphqlOf({}, [{ type: "RATE_LIMITED", message: "slow down" }]),
    });

    await recordFactoryTicket(deps, "/repo", "writer", "#4", shareOf);

    expect(recordFactoryVerdicts).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      [{ ticket: 4, outcome: "unreadable" }],
      "spawn",
    );
  });
});
