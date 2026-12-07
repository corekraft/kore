import { beforeEach, describe, expect, it, vi } from "vitest";
import { runDecisionInbox, type CarriedOf } from "../decision/index.js";
import { arrangeDefaults, ok } from "./decision-inbox-commands-support.js";
import { decisionInboxCommands } from "./decision-inbox-commands.js";
import { inboxFlags } from "./decision-inbox-flags.js";
import { context } from "./decision-two-way-digest-support.js";

vi.mock("./decision-page-state.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./decision-page-state.js")>()),
  pagelessReaderOf: () => async () => ({ items: [] }),
}));
vi.mock("../decision/index.js", () => ({
  decisionNoDefaultAdvisorOn: vi.fn(),
  decisionDoubtToAdvisorOn: vi.fn(),
  decisionBriefDedupeOn: vi.fn(),
  decisionInboxCounterOn: vi.fn(),
  decisionInboxRecheckOn: vi.fn(),
  decisionTwoWayCheckOn: vi.fn(),
  heldLines: vi.fn(),
  runDecisionInbox: vi.fn(),
}));
vi.mock("../ledger/index.js");
vi.mock("./decision-two-way-digest-reads.js", () => ({
  readDigestSource: vi.fn(),
}));
vi.mock("./decision-inbox-flags.js", () => ({ inboxFlags: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({ ownerLogin: vi.fn() }));

const FLAGS = {
  charterOn: false,
  twoWayOn: true,
  recheckOn: false,
  counterOn: false,
  pageless: async () => ({ items: [] }),
};

async function inputWith(carriedOf: CarriedOf | undefined) {
  vi.mocked(inboxFlags).mockResolvedValue({ ...FLAGS, carriedOf });
  await decisionInboxCommands["inbox"]?.run(context({}, false).ctx);
  return vi.mocked(runDecisionInbox).mock.calls[0]?.[1];
}

beforeEach(() => {
  arrangeDefaults();
  vi.mocked(runDecisionInbox).mockResolvedValue(ok(true));
});

describe("decision inbox with the chain reader inboxFlags gives", () => {
  it("hands it to the run", async () => {
    const reader = vi.fn();

    await expect(inputWith(reader)).resolves.toHaveProperty(
      "carriedOf",
      reader,
    );
  });

  it("hands the run none when there is none", async () => {
    await expect(inputWith(undefined)).resolves.not.toHaveProperty("carriedOf");
  });
});
