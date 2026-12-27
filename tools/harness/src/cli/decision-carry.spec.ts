import { beforeEach, describe, expect, it, vi } from "vitest";
import { carriedRound } from "../decision/index.js";
import { ghJson } from "../ledger/index.js";
import { contextWith } from "./command-support.js";
import { carriedOfPort } from "./decision-carry.js";
import { roundPorts } from "./decision-post-dedupe.js";

vi.mock("../decision/index.js", () => ({
  markerAuthorsOn: vi.fn(() => Promise.resolve(false)),
  DecisionError: class extends Error {},
  carriedRound: vi.fn(),
}));
vi.mock("../ledger/index.js", () => ({ ghJson: vi.fn() }));
vi.mock("./marker-author-reads.js", () => ({
  trustedIssueComments: vi.fn(),
}));
vi.mock("./decision-post-dedupe.js", () => ({ roundPorts: vi.fn() }));

const REPO = "corekraft/kore";
const LEDGER = { listOfKind: vi.fn() };
const SUPERSEDED = vi.fn();

function port() {
  return carriedOfPort(
    contextWith({ runner: {} }, {}, false),
    REPO,
    LEDGER,
    false,
    undefined,
  );
}

function ports() {
  const given = vi.mocked(carriedRound).mock.calls[0]?.[0];
  if (given === undefined) {
    throw new Error("carriedRound was not called");
  }
  return given;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(roundPorts).mockImplementation((_ledger, comments) => ({
    comments,
    supersededBriefs: SUPERSEDED,
  }));
});

describe("carriedOfPort", () => {
  it("gives the round carriedRound finds for the brief", async () => {
    const carried = { from: 9, verdicts: ["v"] };
    vi.mocked(carriedRound).mockResolvedValue(carried);

    await expect(port()(10)).resolves.toEqual({ value: carried });
    expect(carriedRound).toHaveBeenCalledWith(expect.anything(), 10, false);
  });

  it("tells carriedRound the unreadable verdict flag is on, so it carries the doubt", async () => {
    vi.mocked(carriedRound).mockResolvedValue(undefined);

    await carriedOfPort(
      contextWith({ runner: {} }, {}, false),
      REPO,
      LEDGER,
      true,
      undefined,
    )(10);

    expect(carriedRound).toHaveBeenCalledWith(expect.anything(), 10, true);
  });

  it("reads an issue's comments and body from its repository", async () => {
    vi.mocked(ghJson).mockResolvedValue({
      body: "the brief",
      comments: [{ body: "a verdict", url: "https://example.com/c" }],
    });
    await port()(10);

    await expect(ports().comments(9)).resolves.toEqual([
      { body: "a verdict", url: "https://example.com/c" },
    ]);
    await expect(ports().body(9)).resolves.toBe("the brief");
    expect(ghJson).toHaveBeenCalledWith(expect.anything(), "issue view", [
      "issue",
      "view",
      "9",
      "--repo",
      REPO,
      "--json",
      "body,comments",
    ]);
  });

  it("returns the error, never an empty round, when an issue cannot be read", async () => {
    vi.mocked(ghJson).mockResolvedValue("gh failed");
    vi.mocked(carriedRound).mockImplementation(async (given) => {
      await given.comments(9);
      return undefined;
    });

    await expect(port()(10)).resolves.toEqual({
      error:
        "The supersession chain cannot be read at #9: gh failed Check that issue with gh issue view 9, then rerun the same command.",
    });
  });

  it("rethrows what is not a decision error", async () => {
    vi.mocked(carriedRound).mockRejectedValue(new Error("boom"));

    await expect(port()(10)).rejects.toThrow("boom");
  });

  it("builds every decision's round ports on the same ledger, so their superseded reads share one cache", async () => {
    vi.mocked(carriedRound).mockResolvedValue(undefined);

    await port()(10);
    await port()(11);

    expect(roundPorts).toHaveBeenNthCalledWith(1, LEDGER, expect.any(Function));
    expect(roundPorts).toHaveBeenNthCalledWith(2, LEDGER, expect.any(Function));
  });
});
