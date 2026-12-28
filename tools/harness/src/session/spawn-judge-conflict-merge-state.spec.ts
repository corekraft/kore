import { beforeEach, describe, expect, it, vi } from "vitest";
import { recordSendBackEvent, sendBackBody } from "../judge/index.js";
import { signedBody } from "../sender/index.js";
import { judgeConflictRefusal } from "./spawn-judge-conflict.js";
import {
  LEDGER,
  deps,
  postsOf,
  viewOf,
} from "./spawn-judge-conflict-support.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  hasSentBack: vi.fn(() => false),
  originRepoOf: vi.fn(() => Promise.resolve("corekraft/kore")),
  recordSendBackEvent: vi.fn(() => Promise.resolve()),
  sendBackBody: vi.fn(),
  sendBackLabel: vi.fn(() => "LABEL @abc1234"),
  sendBackLedgerOf: vi.fn(() => Promise.resolve(LEDGER)),
  trustOf: vi.fn(() => Promise.resolve(undefined)),
}));
vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  signedBody: vi.fn(),
}));
vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sendBackBody).mockReturnValue("BODY");
  vi.mocked(signedBody).mockReturnValue({ body: "SIGNED" });
});

describe("session spawn starts a judge whose merge state is not a conflict", () => {
  it("starts the judge without posting when the pull request is mergeable", async () => {
    const d = deps(viewOf("MERGEABLE"));

    expect(await judgeConflictRefusal(d, "judge", "7")).toBeUndefined();
    expect(postsOf(d)).toEqual([]);
    expect(recordSendBackEvent).not.toHaveBeenCalled();
  });

  it("starts the judge without posting when the merge state is unknown", async () => {
    const d = deps(viewOf("UNKNOWN"));

    expect(await judgeConflictRefusal(d, "judge", "7")).toBeUndefined();
    expect(postsOf(d)).toEqual([]);
    expect(d.stderr).not.toHaveBeenCalled();
  });

  it("starts the judge with a warning, and posts nothing, when gh cannot read the merge state", async () => {
    const d = deps("", 1);

    expect(await judgeConflictRefusal(d, "judge", "7")).toBeUndefined();
    expect(postsOf(d)).toEqual([]);
    expect(d.stderr).toHaveBeenCalledExactlyOnceWith(
      "Could not read the merge state of the pull request given to --pr 7 (gh broke), so the judge starts without the conflict check. Check `gh auth status` and the number given to --pr.\n",
    );
  });

  it("starts the judge with a warning when gh prints a view that is not JSON", async () => {
    const d = deps("not json");

    expect(await judgeConflictRefusal(d, "judge", "7")).toBeUndefined();
    expect(d.stderr).toHaveBeenCalledOnce();
  });
});
