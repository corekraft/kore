import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  decisionBriefDedupeOn,
  decisionCharterMatcherOn,
  decisionDefaultMoneyScreenOn,
  decisionKeepMoneyOnlyOn,
  decisionMoneyScreenZeroCostOn,
  decisionDefaultOn,
  decisionTwoWayCheckOn,
  decisionUnreadableVerdictOn,
  defaultDecisions,
  markerAuthorsOn,
} from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import {
  arrangeDefaults,
  AUDIT_CHECK_OFF,
  AUDIT_OFF,
  command,
  context,
  DUE,
  ENV,
  LEDGER,
  PORT,
  REPO,
  ROOT,
  RUNNER,
} from "./decision-default-support.js";
import { startAdvisors } from "./decision-default-ports.js";
import { readDueDecisions } from "./decision-default-reads.js";
import { markerTrustOf } from "./poll-helpers.js";

vi.mock("../decision/index.js", () => ({
  ownerPageGateOn: vi.fn(async () => false),
  decisionNoDefaultAdvisorOn: vi.fn(),
  decisionDoubtToAdvisorOn: vi.fn(),
  decisionKeepMoneyOnlyOn: vi.fn(),
  decisionDefaultMoneyScreenOn: vi.fn(),
  decisionMoneyScreenZeroCostOn: vi.fn(),
  decisionBriefDedupeOn: vi.fn(),
  markerAuthorsOn: vi.fn(),
  decisionCharterMatcherOn: vi.fn(),
  decisionUnreadableVerdictOn: vi.fn(),
  decisionDefaultOn: vi.fn(),
  decisionTwoWayCheckOn: vi.fn(),
  defaultDecisions: vi.fn(),
}));
vi.mock("../flag/index.js", async (importOriginal) => ({
  FlagError: (await importOriginal<typeof import("../flag/index.js")>())
    .FlagError,
}));
vi.mock("./decision-default-help.js", () => ({ decisionDefaultHelp: {} }));
vi.mock("./decision-default-ports.js", () => ({
  START_ADVISORS: "start-advisors",
  startAdvisors: vi.fn(),
  reportDefaultPages: vi.fn(),
  dryRunnerOf: vi.fn(),
  ledgerPortOf: vi.fn(),
  targetOf: vi.fn(async () => ({
    repo: "corekraft/kore",
    owner: "corekraft-owner",
  })),
}));
vi.mock("./decision-default-reads.js", () => ({
  readDueDecisions: vi.fn(),
  readOwnerStop: vi.fn(() => Promise.resolve({ stopped: false })),
  repoOf: vi.fn(),
}));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({
  markerTrustOf: vi.fn(() => Promise.resolve({ value: undefined })),
  ownerLogin: vi.fn(),
}));

beforeEach(() => {
  vi.resetAllMocks();
  arrangeDefaults();
});

describe("decision default acts only when decision-default-on-silence and decision-two-way-check are both on", () => {
  it("audits, and says why, when decision-default-on-silence is off", async () => {
    const { ctx, deps } = context();

    expect(await command()?.run(ctx)).toBe(0);

    expect(deps.stdout).toHaveBeenCalledWith(AUDIT_OFF);
    expect(defaultDecisions).toHaveBeenCalledWith(
      { runner: RUNNER, target: { repo: REPO, cwd: ROOT }, ledger: PORT },
      {
        defaultOn: false,
        off: "decision-default-on-silence",
        twoWayOn: true,
        env: ENV,
      },
      DUE,
    );
  });

  it("audits with the default acting off, and says why, when decision-default-on-silence is on but decision-two-way-check is off", async () => {
    vi.mocked(decisionDefaultOn).mockResolvedValue(true);
    vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(false);
    const { ctx, deps } = context();

    await command()?.run(ctx);

    expect(deps.stdout).toHaveBeenCalledWith(AUDIT_CHECK_OFF);
    expect(defaultDecisions).toHaveBeenCalledWith(
      expect.anything(),
      {
        defaultOn: false,
        off: "decision-two-way-check",
        twoWayOn: false,
        env: ENV,
      },
      DUE,
    );
  });

  it("acts, and prints no mode line, when both flags are on", async () => {
    vi.mocked(decisionDefaultOn).mockResolvedValue(true);
    vi.mocked(defaultDecisions).mockResolvedValue([
      { issue: 7, action: "defaulted", reasons: ["the recommendation stands"] },
    ]);
    const { ctx, deps } = context();

    expect(await command()?.run(ctx)).toBe(0);

    expect(defaultDecisions).toHaveBeenCalledWith(
      expect.anything(),
      { defaultOn: true, twoWayOn: true, env: ENV },
      DUE,
    );
    expect(deps.stdout).toHaveBeenCalledExactlyOnceWith(
      "#7 defaulted: the recommendation stands\n",
    );
  });
});

describe("a malformed overlay refuses with exit 1 and runs nothing", () => {
  it("refuses with the flag's message when decision-default-on-silence cannot be read", async () => {
    vi.mocked(decisionDefaultOn).mockRejectedValue(
      new FlagError("local overlay is malformed"),
    );
    const { ctx, deps } = context();

    expect(await command()?.run(ctx)).toBe(1);

    expect(deps.stderr).toHaveBeenCalledWith("local overlay is malformed\n");
    expect(readDueDecisions).not.toHaveBeenCalled();
    expect(defaultDecisions).not.toHaveBeenCalled();
  });

  it("refuses with the flag's message when decision-two-way-check cannot be read", async () => {
    vi.mocked(decisionTwoWayCheckOn).mockRejectedValue(
      new FlagError("local overlay is malformed"),
    );
    const { ctx, deps } = context();

    expect(await command()?.run(ctx)).toBe(1);

    expect(deps.stderr).toHaveBeenCalledWith("local overlay is malformed\n");
    expect(defaultDecisions).not.toHaveBeenCalled();
  });

  it("rethrows an error that is not a flag error", async () => {
    vi.mocked(decisionDefaultOn).mockRejectedValue(new Error("disk gone"));
    const { ctx } = context();

    await expect(command()?.run(ctx)).rejects.toThrow("disk gone");
  });
});

describe("decision default reads the charter matcher flag", () => {
  it("has the due decisions read with the charter matcher on while decision-charter-matcher is on", async () => {
    vi.mocked(decisionCharterMatcherOn).mockResolvedValue(true);
    const { ctx } = context();

    await command()?.run(ctx);

    expect(vi.mocked(readDueDecisions).mock.calls[0]?.[4]?.charterOn).toBe(
      true,
    );
  });
});

describe("decision default hands the default run the money-only flag", () => {
  it.each([
    [true, true],
    [false, undefined],
  ])(
    "with decision-keep-money-only %s, hands the run the rule as %s",
    async (on, expected) => {
      vi.mocked(decisionKeepMoneyOnlyOn).mockResolvedValue(on);
      const { ctx } = context();

      await command()?.run(ctx);

      expect(vi.mocked(defaultDecisions).mock.calls[0]?.[1].moneyOnlyOn).toBe(
        expected,
      );
    },
  );
});

describe("decision default hands the default run the money screen flag", () => {
  it("hands the run money screen on while decision-default-money-screen is on", async () => {
    vi.mocked(decisionDefaultMoneyScreenOn).mockResolvedValue(true);
    const { ctx } = context();

    await command()?.run(ctx);

    expect(vi.mocked(defaultDecisions).mock.calls[0]?.[1]).toMatchObject({
      moneyScreenOn: true,
    });
  });

  it("hands the run no money screen flag while decision-default-money-screen is off", async () => {
    vi.mocked(decisionDefaultMoneyScreenOn).mockResolvedValue(false);
    const { ctx } = context();

    await command()?.run(ctx);

    expect(vi.mocked(defaultDecisions).mock.calls[0]?.[1]).not.toHaveProperty(
      "moneyScreenOn",
    );
  });

  it("hands the run the zero-cost release while decision-money-screen-zero-cost is on", async () => {
    vi.mocked(decisionMoneyScreenZeroCostOn).mockResolvedValue(true);
    const { ctx } = context();

    await command()?.run(ctx);

    expect(vi.mocked(defaultDecisions).mock.calls[0]?.[1]).toMatchObject({
      zeroCostOn: true,
    });
  });

  it("hands the run no zero-cost release while decision-money-screen-zero-cost is off", async () => {
    vi.mocked(decisionMoneyScreenZeroCostOn).mockResolvedValue(false);
    const { ctx } = context();

    await command()?.run(ctx);

    expect(vi.mocked(defaultDecisions).mock.calls[0]?.[1]).not.toHaveProperty(
      "zeroCostOn",
    );
  });
});

describe("decision default reads the marker-known-authors trust", () => {
  it("has the due decisions read with the configured owner as the trusted author while marker-known-authors is on", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);
    vi.mocked(markerTrustOf).mockResolvedValue({ value: { owner: "junners" } });
    const { ctx } = context();

    await command()?.run(ctx);

    expect(vi.mocked(readDueDecisions).mock.calls[0]?.[4]?.trust).toEqual({
      owner: "junners",
    });
  });
});

describe("decision default reads the unreadable verdict flag", () => {
  it("has the due decisions read with the unreadable verdict flag on while decision-unreadable-verdict is on", async () => {
    vi.mocked(decisionUnreadableVerdictOn).mockResolvedValue(true);
    const { ctx } = context();

    await command()?.run(ctx);

    expect(vi.mocked(readDueDecisions).mock.calls[0]?.[4]?.unreadableOn).toBe(
      true,
    );
  });

  it("hands the due decisions read no unreadable verdict flag while it is off", async () => {
    const { ctx } = context();

    await command()?.run(ctx);

    expect(vi.mocked(readDueDecisions).mock.calls[0]?.[4]).not.toHaveProperty(
      "unreadableOn",
    );
  });
});

describe("decision default with decision-brief-dedupe", () => {
  it("reads the due decisions with the ledger's chains with the flag on", async () => {
    vi.mocked(decisionBriefDedupeOn).mockResolvedValue(true);

    await command()?.run(context().ctx);

    expect(vi.mocked(readDueDecisions).mock.calls[0]?.[4]?.chains).toBe(LEDGER);
  });

  it("hands the read no chains with the flag off", async () => {
    await command()?.run(context().ctx);

    expect(
      vi.mocked(readDueDecisions).mock.calls[0]?.[4]?.chains,
    ).toBeUndefined();
  });
});

describe("decision default --start-advisors", () => {
  const started = { "start-advisors": true };

  beforeEach(() => {
    vi.mocked(decisionDefaultOn).mockResolvedValue(true);
  });

  it("hands the due decisions and their results to the advisors, and exits by their outcome", async () => {
    vi.mocked(startAdvisors).mockResolvedValueOnce(true);
    const { ctx } = context(started);
    expect(await command()?.run(ctx)).toBe(0);
    expect(startAdvisors).toHaveBeenCalledWith(ctx, REPO, LEDGER, DUE, []);

    vi.mocked(startAdvisors).mockResolvedValueOnce(false);
    expect(await command()?.run(ctx)).toBe(1);
  });

  it("starts nothing while the run only audits", async () => {
    vi.mocked(decisionDefaultOn).mockResolvedValue(false);
    await command()?.run(context(started).ctx);
    expect(startAdvisors).not.toHaveBeenCalled();
  });
});
