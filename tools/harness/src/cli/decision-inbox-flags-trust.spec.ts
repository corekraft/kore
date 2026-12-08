import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  decisionBriefDedupeOn,
  decisionCharterMatcherOn,
  decisionInboxCounterOn,
  decisionInboxRecheckOn,
  decisionTwoWayCheckOn,
  decisionUnreadableVerdictOn,
  markerAuthorsOn,
} from "../decision/index.js";
import { contextWith } from "./command-support.js";
import { carriedOfPort } from "./decision-carry.js";
import { inboxFlags } from "./decision-inbox-flags.js";
import { trustedIssueComments } from "./marker-author-reads.js";
import { markerTrustOf } from "./poll-helpers.js";

vi.mock("./decision-page-state.js", () => ({
  listedPagesOf: async () => ({
    pageState: async () => ({ state: "current" }),
    pageless: async () => ({ items: [], unknown: [] }),
  }),
}));
vi.mock("../decision/index.js", () => ({
  ownerPageGateOn: vi.fn(async () => false),
  decisionNoDefaultAdvisorOn: vi.fn(),
  decisionDoubtToAdvisorOn: vi.fn(),
  decisionKeepMoneyOnlyOn: vi.fn(),
  decisionBriefDedupeOn: vi.fn(),
  decisionCharterMatcherOn: vi.fn(),
  decisionInboxCounterOn: vi.fn(),
  decisionInboxRecheckOn: vi.fn(),
  decisionTwoWayCheckOn: vi.fn(),
  decisionUnreadableVerdictOn: vi.fn(),
  markerAuthorsOn: vi.fn(),
}));
vi.mock("./decision-carry.js", () => ({ carriedOfPort: vi.fn() }));
vi.mock("./marker-author-reads.js", () => ({
  trustedIssueComments: vi.fn(),
}));
vi.mock("./poll-helpers.js", () => ({ markerTrustOf: vi.fn() }));

const TRUST = { owner: "junners" };
const LEDGER = { listOfKind: vi.fn() };
const context = () =>
  contextWith({ fs: {}, root: () => Promise.resolve("/r") });
const read = () =>
  inboxFlags(context(), { repo: "corekraft/kore", root: "/r" }, LEDGER);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(decisionBriefDedupeOn).mockResolvedValue(false);
  vi.mocked(decisionCharterMatcherOn).mockResolvedValue(false);
  vi.mocked(decisionInboxCounterOn).mockResolvedValue(false);
  vi.mocked(decisionInboxRecheckOn).mockResolvedValue(false);
  vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(false);
  vi.mocked(decisionUnreadableVerdictOn).mockResolvedValue(false);
  vi.mocked(markerAuthorsOn).mockResolvedValue(true);
  vi.mocked(markerTrustOf).mockResolvedValue({ value: TRUST });
});

describe("inboxFlags with marker-known-authors on", () => {
  it("gives the carry port the trust, so superseded verdicts are filtered too", async () => {
    vi.mocked(decisionBriefDedupeOn).mockResolvedValue(true);
    vi.mocked(carriedOfPort).mockReturnValue(vi.fn());

    await read();

    expect(carriedOfPort).toHaveBeenCalledWith(
      expect.anything(),
      "corekraft/kore",
      LEDGER,
      false,
      TRUST,
    );
  });

  it("gives an authored reader that maps the trusted comments to the inbox's shape", async () => {
    vi.mocked(trustedIssueComments).mockResolvedValue({
      value: [
        {
          id: 9,
          body: "approve",
          createdAt: "2026-12-01",
          url: "u",
          login: "junners",
          author: { login: "junners", type: "User" },
        },
      ],
    });

    const flags = await read();

    expect(flags).toMatchObject({ authored: expect.any(Function) });
    if (typeof flags !== "string" && flags.authored !== undefined) {
      await expect(flags.authored(7)).resolves.toEqual([
        { id: 9, login: "junners", body: "approve", at: "2026-12-01" },
      ]);
    }
    expect(trustedIssueComments).toHaveBeenCalledWith(
      expect.anything(),
      "corekraft/kore",
      7,
      TRUST,
    );
  });

  it("refuses with the trust's message when the trust cannot be read", async () => {
    vi.mocked(markerTrustOf).mockResolvedValue({ error: "no ownerLogin" });

    await expect(read()).resolves.toBe("no ownerLogin");
  });
});

describe("inboxFlags with marker-known-authors off", () => {
  it("gives no authored reader and passes no trust to the carry port", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(false);
    vi.mocked(markerTrustOf).mockResolvedValue({ value: undefined });
    vi.mocked(decisionBriefDedupeOn).mockResolvedValue(true);
    vi.mocked(carriedOfPort).mockReturnValue(vi.fn());

    const flags = await read();

    expect(flags).not.toHaveProperty("authored");
    expect(carriedOfPort).toHaveBeenCalledWith(
      expect.anything(),
      "corekraft/kore",
      LEDGER,
      false,
      undefined,
    );
  });
});
