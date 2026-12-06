import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  decisionBriefDedupeOn,
  decisionCharterMatcherOn,
  decisionTwoWayCheckOn,
  decisionUnreadableVerdictOn,
} from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import { contextWith } from "./command-support.js";
import { carriedOfPort } from "./decision-carry.js";
import { inboxFlags } from "./decision-inbox-flags.js";

vi.mock("../decision/index.js", () => ({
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
