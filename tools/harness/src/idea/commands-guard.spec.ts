// harness idea new and show for a harness idea with a guard metric (#2406).
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  FIELDS,
  context,
  create,
  prepareCommands,
  show,
} from "./commands-support.js";
import { attachGuard } from "./guard.js";
import type { FakeDeps, FakeRepository } from "./idea-support.js";
import { recordFixture } from "./idea-support.js";
import { IdeaError, harnessHypothesis } from "./record.js";
import { attachTier, tierFromFlags } from "./tier.js";

// Factories, not automocks: an automock loads the real module, which the budget charges to each test.
vi.mock("../flow/index.js", () => ({
  flowMetricNames: vi.fn(() => ["m", "g"]),
}));
vi.mock("./repository.js");
vi.mock("./sync.js");
vi.mock("./tier.js", () => ({ attachTier: vi.fn(), tierFromFlags: vi.fn() }));
vi.mock("./guard.js", () => ({ attachGuard: vi.fn() }));
vi.mock("./record.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./record.js")>()),
  harnessHypothesis: vi.fn(),
  scalar: vi.fn((_flag: string, value: string | undefined) => value),
}));

let deps: FakeDeps;
let repo: FakeRepository;
const HARNESS = { metric: "m", direction: "down" as const, window: "7d" };

beforeEach(() => {
  ({ deps, repo } = prepareCommands());
  vi.mocked(harnessHypothesis).mockReturnValue(HARNESS);
  vi.mocked(tierFromFlags).mockReturnValue(undefined);
  vi.mocked(attachTier).mockImplementation((harness) => harness);
  repo.create.mockResolvedValue({ created: true, record: recordFixture() });
});

describe("harness idea new with a guard metric", () => {
  it("attaches the guard to the hypothesis, checked against the flow report's metrics", async () => {
    const guarded = { ...HARNESS, guardMetric: "g" };
    vi.mocked(attachGuard).mockReturnValue(guarded);

    await create.run(context(deps, { ...FIELDS, "guard-metric": "g" }));

    expect(vi.mocked(attachGuard).mock.calls).toEqual([
      [
        HARNESS,
        { guardMetric: "g", tierChange: undefined, metrics: ["m", "g"] },
      ],
    ]);
    expect(repo.create.mock.calls[0]?.[1]).toMatchObject({ harness: guarded });
  });

  it("hands the tier change to the guard too, so a tier idea's guard stays in its tier block", async () => {
    vi.mocked(attachGuard).mockImplementation((harness) => harness);

    await create.run(
      context(deps, { ...FIELDS, "tier-change": "model", "guard-metric": "g" }),
    );

    expect(vi.mocked(attachGuard).mock.calls[0]?.[1]).toMatchObject({
      guardMetric: "g",
      tierChange: "model",
    });
  });

  it("reports a refused guard on stderr, exits 1 and writes nothing", async () => {
    vi.mocked(attachGuard).mockImplementation(() => {
      throw new IdeaError("--guard-metric needs --kind harness");
    });

    expect(
      await create.run(context(deps, { ...FIELDS, "guard-metric": "g" })),
    ).toBe(1);
    expect(deps.stderr.mock.calls).toEqual([
      ["--guard-metric needs --kind harness\n"],
    ]);
    expect(repo.create).not.toHaveBeenCalled();
  });
});

describe("harness idea show for a harness idea with a guard metric", () => {
  it("prints the guard metric after the hypothesis", async () => {
    repo.get.mockResolvedValue(
      recordFixture({ harness: { ...HARNESS, guardMetric: "g" } }),
    );

    await show.run(context(deps, { idea: "1" }));

    expect(deps.stdout.mock.calls[0]?.[0]).toContain(
      "Harness hypothesis: m down within 7d\nGuard metric: g\nFile:",
    );
  });

  it("prints no guard line for a harness idea that declares none", async () => {
    repo.get.mockResolvedValue(recordFixture({ harness: HARNESS }));

    await show.run(context(deps, { idea: "1" }));

    expect(deps.stdout.mock.calls[0]?.[0]).not.toContain("Guard metric");
  });
});
