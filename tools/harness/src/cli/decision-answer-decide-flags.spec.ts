import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  decideAnswer,
  decisionBriefDedupeOn,
  decisionUnreadableVerdictOn,
  parseBrief,
  twoWayOf,
  type AnswerAction,
} from "../decision/index.js";
import { ghJson } from "../ledger/index.js";
import type { IssueInput } from "../plan/index.js";
import { contextWith } from "./command-support.js";
import { carriedOfPort } from "./decision-carry.js";
import { answerFlagsOf, decideOne } from "./decision-answer-decide.js";
import { openLedger } from "./ledger-commands.js";

vi.mock("../decision/index.js", () => ({
  decideAnswer: vi.fn(),
  decisionBriefDedupeOn: vi.fn(),
  decisionCharterMatcherOn: vi.fn(),
  decisionFreeTextReadbackOn: vi.fn(),
  decisionTwoWayCheckOn: vi.fn(),
  decisionUnreadableVerdictOn: vi.fn(),
  markerAuthorsOn: vi.fn(),
  parseBrief: vi.fn(),
  twoWayOf: vi.fn(),
}));
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  ghJson: vi.fn(),
}));
vi.mock("./decision-carry.js", () => ({ carriedOfPort: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({
  markerTrustOf: vi.fn(() => Promise.resolve({ value: undefined })),
}));

const SCOPE = { repo: "corekraft/kore", owner: "corekraft-owner" };
const COMMENTS = [
  {
    body: "the owner's reply",
    createdAt: "2026-11-29T10:00:00Z",
    author: { login: "corekraft-owner" },
  },
];
const DECISION: IssueInput = {
  number: 12,
  state: "open",
  labels: ["shape:decision"],
  body: "a brief",
  blockedBy: [],
};
const ACTION: AnswerAction = { outcome: "none", reason: "no owner reply" };

function context() {
  const runner = { run: vi.fn() };
  return contextWith({ runner, env: { KORE_ROLE: "lead" } });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseBrief).mockReturnValue({ missing: [] });
  vi.mocked(twoWayOf).mockReturnValue(false);
  vi.mocked(decideAnswer).mockReturnValue(ACTION);
  vi.mocked(ghJson).mockResolvedValue({ comments: COMMENTS });
});

describe("decideOne with the ledger's supersession chains", () => {
  const LEDGER = { listOfKind: vi.fn() };
  const carriedOf = vi.fn();
  const decide = () =>
    decideOne(context(), SCOPE, [DECISION], DECISION, {
      twoWayOn: true,
      readingOn: false,
      chains: LEDGER,
      trust: undefined,
    });

  beforeEach(() => {
    carriedOf.mockReset();
    vi.mocked(carriedOfPort).mockReturnValue(carriedOf);
  });

  it("routes on the round carried to the decision", async () => {
    const carried = { from: 9, verdicts: ["v"] };
    carriedOf.mockResolvedValue({ value: carried });

    await decide();

    expect(carriedOf).toHaveBeenCalledWith(12);
    expect(twoWayOf).toHaveBeenCalledWith(
      expect.objectContaining({ issue: 12, carried }),
      true,
      undefined,
    );
  });

  it("answers nothing when the chain cannot be read", async () => {
    carriedOf.mockResolvedValue({ error: "gh failed" });

    await expect(decide()).resolves.toEqual({ error: "gh failed" });
    expect(decideAnswer).not.toHaveBeenCalled();
  });
});

describe("answerFlagsOf with the unreadable verdict flag", () => {
  const read = () =>
    answerFlagsOf(
      contextWith({ fs: {}, root: () => Promise.resolve("/repo") }),
    );

  it("gives unreadableOn with decision-unreadable-verdict on", async () => {
    vi.mocked(decisionUnreadableVerdictOn).mockResolvedValue(true);

    await expect(read()).resolves.toMatchObject({ unreadableOn: true });
  });

  it("gives no unreadableOn key with the flag off", async () => {
    vi.mocked(decisionUnreadableVerdictOn).mockResolvedValue(false);

    await expect(read()).resolves.not.toHaveProperty("unreadableOn");
  });
});

describe("answerFlagsOf with decision-brief-dedupe", () => {
  const LEDGER = { listOfKind: vi.fn() };
  const read = () =>
    answerFlagsOf(
      contextWith({ fs: {}, root: () => Promise.resolve("/repo") }),
    );

  it("gives the ledger's chains with the flag on", async () => {
    vi.mocked(decisionBriefDedupeOn).mockResolvedValue(true);
    vi.mocked(openLedger).mockResolvedValue({ ledger: LEDGER } as never);

    await expect(read()).resolves.toHaveProperty("chains", LEDGER);
  });

  it("returns the error when the ledger cannot be opened", async () => {
    vi.mocked(decisionBriefDedupeOn).mockResolvedValue(true);
    vi.mocked(openLedger).mockResolvedValue({ error: "no ledger" });

    await expect(read()).resolves.toEqual({ error: "no ledger" });
  });

  it("opens no ledger with the flag off", async () => {
    await expect(read()).resolves.not.toHaveProperty("chains");
    expect(openLedger).not.toHaveBeenCalled();
  });
});
