import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  decisionBriefDedupeOn,
  decisionCharterMatcherOn,
  decisionDoubtToAdvisorOn,
  decisionKeepMoneyOnlyOn,
  decisionNoDefaultAdvisorOn,
  decisionTwoWayCheckOn,
  decisionUnreadableVerdictOn,
  ownerPageGateOn,
} from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import { contextWith } from "./command-support.js";
import { carriedOfPort } from "./decision-carry.js";
import { inboxFlags } from "./decision-inbox-flags.js";
import { listedPagesOf } from "./decision-page-state.js";
import { markerTrustOf } from "./poll-helpers.js";

vi.mock("./decision-page-state.js", () => ({ listedPagesOf: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({ markerTrustOf: vi.fn() }));
vi.mock("../decision/index.js", () => ({
  ownerPageGateOn: vi.fn(async () => false),
  decisionNoDefaultAdvisorOn: vi.fn(),
  decisionDoubtToAdvisorOn: vi.fn(),
  decisionKeepMoneyOnlyOn: vi.fn(),
  markerAuthorsOn: vi.fn(() => Promise.resolve(false)),
  decisionBriefDedupeOn: vi.fn(),
  decisionCharterMatcherOn: vi.fn(),
  decisionUnreadableVerdictOn: vi.fn(),
  decisionInboxCounterOn: vi.fn(),
  decisionInboxRecheckOn: vi.fn(),
  decisionTwoWayCheckOn: vi.fn(),
}));
vi.mock("../flag/index.js", async (importOriginal) => ({
  FlagError: (await importOriginal<typeof import("../flag/index.js")>())
    .FlagError,
}));
vi.mock("./decision-carry.js", () => ({ carriedOfPort: vi.fn() }));

const WHERE = { repo: "corekraft/kore", root: "/repo" };
const LEDGER = { listOfKind: vi.fn() };
const read = () =>
  inboxFlags(contextWith({ fs: {} }, {}, false), WHERE, LEDGER);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(markerTrustOf).mockResolvedValue({ value: undefined });
  vi.mocked(listedPagesOf).mockResolvedValue({
    pageState: vi.fn(),
    pageless: vi.fn(),
  });
});

describe("inboxFlags", () => {
  it("gives a chain reader with decision-brief-dedupe on", async () => {
    const reader = vi.fn();
    vi.mocked(decisionBriefDedupeOn).mockResolvedValue(true);
    vi.mocked(carriedOfPort).mockReturnValue(reader);

    await expect(read()).resolves.toMatchObject({ carriedOf: reader });
    expect(carriedOfPort).toHaveBeenCalledWith(
      expect.anything(),
      WHERE.repo,
      LEDGER,
      false,
      undefined,
    );
  });

  it("gives charterOn with decision-charter-matcher on", async () => {
    vi.mocked(decisionCharterMatcherOn).mockResolvedValue(true);

    await expect(read()).resolves.toMatchObject({ charterOn: true });
  });

  it("gives unreadableOn with decision-unreadable-verdict on", async () => {
    vi.mocked(decisionUnreadableVerdictOn).mockResolvedValue(true);

    await expect(read()).resolves.toMatchObject({ unreadableOn: true });
  });

  it("gives doubtToAdvisorOn with decision-doubt-to-advisor on", async () => {
    vi.mocked(decisionDoubtToAdvisorOn).mockResolvedValue(true);

    await expect(read()).resolves.toMatchObject({ doubtToAdvisorOn: true });
  });

  it("gives no doubtToAdvisorOn key with decision-doubt-to-advisor off, so the run's calls stay as before", async () => {
    vi.mocked(decisionDoubtToAdvisorOn).mockResolvedValue(false);

    await expect(read()).resolves.not.toHaveProperty("doubtToAdvisorOn");
  });

  it("gives noDefaultAdvisorOn with decision-no-default-advisor on", async () => {
    vi.mocked(decisionNoDefaultAdvisorOn).mockResolvedValue(true);

    await expect(read()).resolves.toMatchObject({ noDefaultAdvisorOn: true });
  });

  it("gives no noDefaultAdvisorOn key with decision-no-default-advisor off, so the run's calls stay as before", async () => {
    vi.mocked(decisionNoDefaultAdvisorOn).mockResolvedValue(false);

    await expect(read()).resolves.not.toHaveProperty("noDefaultAdvisorOn");
  });

  it("gives none with the flag off", async () => {
    await expect(read()).resolves.toMatchObject({ carriedOf: undefined });
    expect(carriedOfPort).not.toHaveBeenCalled();
  });

  it("returns a malformed overlay's message", async () => {
    vi.mocked(decisionTwoWayCheckOn).mockRejectedValue(
      new FlagError("overlay is malformed"),
    );

    await expect(read()).resolves.toBe("overlay is malformed");
  });
});

describe("inboxFlags when the owner-pages listing is read", () => {
  it("gives the gate's state with the listing's page reader and page list", async () => {
    const pageState = vi.fn();
    const pageless = vi.fn();
    vi.mocked(listedPagesOf).mockResolvedValue({ pageState, pageless });
    vi.mocked(ownerPageGateOn).mockResolvedValue(true);

    await expect(read()).resolves.toMatchObject({
      pageGateOn: true,
      pageState,
      pageless,
    });
  });
});

describe("inboxFlags when the owner-pages listing fails", () => {
  const CAUSE = "gh decision pages on owner-pages failed: HTTP 502.";

  beforeEach(() => {
    vi.mocked(listedPagesOf).mockResolvedValue({ error: CAUSE });
  });

  it("with the gate on, refuses, naming the cause and the fix", async () => {
    vi.mocked(ownerPageGateOn).mockResolvedValue(true);

    await expect(read()).resolves.toBe(
      "The decision pages on owner-pages cannot be listed, so owner-page-gate cannot tell which items have a page, and the decision inbox writes nothing: gh decision pages on owner-pages failed: HTTP 502. Fix that read, then rerun harness decision inbox.",
    );
  });

  it("with the gate off, gives no page state, and a list that names the cause", async () => {
    vi.mocked(ownerPageGateOn).mockResolvedValue(false);

    const flags = await read();

    expect(flags).toMatchObject({ pageGateOn: false });
    expect(flags).not.toHaveProperty("pageState");
    await expect(
      typeof flags === "string"
        ? flags
        : flags.pageless({ checks: [], withheld: [], incomplete: [] }),
    ).resolves.toEqual({ error: CAUSE });
  });
});

describe("inboxFlags reads decision-keep-money-only", () => {
  it("hands the inbox the money-only rule only while the flag is on", async () => {
    vi.mocked(decisionKeepMoneyOnlyOn).mockResolvedValue(true);
    await expect(read()).resolves.toMatchObject({ moneyOnlyOn: true });

    vi.mocked(decisionKeepMoneyOnlyOn).mockResolvedValue(false);
    await expect(read()).resolves.not.toHaveProperty("moneyOnlyOn");
  });
});
