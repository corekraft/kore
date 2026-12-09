import { beforeEach, describe, expect, it, vi } from "vitest";
import { loopOwnerStopOn, standingHoldOf } from "../decision/index.js";
import { ghJson } from "../ledger/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { ownerLogin } from "./poll-helpers.js";
import { ownerStopOf, stopFlagOn, stopReasonOf } from "./owner-stop-gate.js";

vi.mock("../decision/index.js", () => ({
  loopOwnerStopOn: vi.fn(),
  standingHoldOf: vi.fn(),
}));
vi.mock("../flag/index.js", () => ({ FlagError: class extends Error {} }));
vi.mock("../runtime/index.js", () => ({ bundleMainRoot: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({
  DEFAULT_REPO: "corekraft/kore",
  ownerLogin: vi.fn(),
}));
vi.mock("../ledger/index.js", () => ({
  ghJson: vi.fn(),
  OWNER_ITEMS_ISSUE: 1923,
}));

const REPO = "corekraft/kore";
const OWNER = "owner-login";
const context = () => contextWith({ fs: {}, runner: {} }, {}, false);
const read = () => ownerStopOf(context(), REPO, OWNER);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(ownerLogin).mockResolvedValue(OWNER);
  vi.mocked(bundleMainRoot).mockResolvedValue("/main");
  vi.mocked(loopOwnerStopOn).mockResolvedValue(true);
  vi.mocked(ghJson).mockResolvedValue({
    comments: [
      {
        author: { login: OWNER },
        body: "hold all",
        createdAt: "2026-12-04T10:00:00Z",
        url: "https://example.com/c/1",
      },
    ],
  });
});

describe("the owner stop gate", () => {
  it("reads loop-owner-stop from the main checkout, never the session's", async () => {
    expect(await stopFlagOn(context())).toBe(true);
    expect(loopOwnerStopOn).toHaveBeenCalledWith(expect.anything(), "/main");
  });

  it("refuses when the main checkout cannot be found, so the stop is not skipped", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(undefined);

    await expect(read()).rejects.toThrow(
      /Cannot find the main checkout.*harness-build/,
    );
    expect(ghJson).not.toHaveBeenCalled();
  });

  it("reads nothing from GitHub, and stops nothing, while loop-owner-stop is off", async () => {
    vi.mocked(loopOwnerStopOn).mockResolvedValue(false);

    expect(await read()).toEqual({ stopped: false });
    expect(ghJson).not.toHaveBeenCalled();
  });

  it("hands the owner-items comments and the owner's login to the hold reader", async () => {
    await read();

    expect(ghJson).toHaveBeenCalledWith(expect.anything(), "issue view", [
      "issue",
      "view",
      "1923",
      "--repo",
      REPO,
      "--json",
      "comments",
    ]);
    expect(standingHoldOf).toHaveBeenCalledWith(
      [
        {
          login: OWNER,
          body: "hold all",
          at: "2026-12-04T10:00:00Z",
          url: "https://example.com/c/1",
        },
      ],
      OWNER,
    );
  });

  it("stops nothing when no hold stands", async () => {
    expect(await read()).toEqual({ stopped: false });
  });

  it("stops, naming the hold, its time, its comment and how to lift it", async () => {
    vi.mocked(standingHoldOf).mockReturnValue({
      at: "2026-12-04T10:00:00Z",
      url: "https://example.com/c/1",
    });

    expect(await read()).toEqual({
      stopped: true,
      reason:
        "The owner's hold all on #1923 stands since 2026-12-04T10:00:00Z (https://example.com/c/1). It stays until the owner writes an untagged resume on #1923.",
    });
  });

  it.each([
    ["gh fails", "gh issue view failed: no auth"],
    ["gh prints no comment list", {}],
  ])("fails closed with the next step when %s", async (_name, answer) => {
    vi.mocked(ghJson).mockResolvedValue(answer);

    const result = await read();

    expect(result).toEqual({
      error: expect.stringMatching(
        /cannot tell whether the owner's hold all stands.*gh auth status/,
      ) as unknown,
    });
  });
});

describe("the owner stop reason", () => {
  const reason = () => stopReasonOf(context());

  it("reads no owner login and reports no stop while loop-owner-stop is off", async () => {
    vi.mocked(loopOwnerStopOn).mockResolvedValue(false);

    expect(await reason()).toBeUndefined();
    expect(ownerLogin).not.toHaveBeenCalled();
    expect(ghJson).not.toHaveBeenCalled();
  });

  it("names the standing hold when the owner's hold all stands", async () => {
    vi.mocked(standingHoldOf).mockReturnValue({
      at: "2026-12-04T10:00:00Z",
      url: "https://example.com/c/1",
    });

    expect(await reason()).toContain("https://example.com/c/1");
  });

  it("reports no stop when no hold stands", async () => {
    vi.mocked(standingHoldOf).mockReturnValue(undefined);

    expect(await reason()).toBeUndefined();
  });

  it("throws the owner login error, so a stop that cannot be read refuses", async () => {
    vi.mocked(ownerLogin).mockResolvedValue({ error: "no login here" });

    await expect(reason()).rejects.toThrow("no login here");
  });
});
