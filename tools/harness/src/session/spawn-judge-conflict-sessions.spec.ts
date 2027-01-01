import { beforeEach, describe, expect, it, vi } from "vitest";
import { recordSendBackEvent, sendBackBody } from "../judge/index.js";
import { signedBody } from "../sender/index.js";
import { overlay, testHarness } from "../testing/index.js";
import { FAILED } from "./output.js";
import { CONFLICT_TEXT, judgeConflictRefusal } from "./spawn-judge-conflict.js";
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

describe("session spawn reads the merge state only for a judge given a pull request", () => {
  it("reads the named pull request's head, merge state and comments through gh, in the origin repository", async () => {
    const d = deps(viewOf("MERGEABLE"));

    await judgeConflictRefusal(d, "judge", "7");

    expect(d.runner.run).toHaveBeenCalledExactlyOnceWith(
      "gh",
      [
        "pr",
        "view",
        "7",
        "--repo",
        "corekraft/kore",
        "--json",
        "headRefOid,mergeable,comments",
      ],
      { cwd: "/main" },
    );
  });

  it("reads nothing for a judge spawned without a pull request", async () => {
    const d = deps(viewOf("CONFLICTING"));

    expect(await judgeConflictRefusal(d, "judge", undefined)).toBeUndefined();
    expect(d.runner.run).not.toHaveBeenCalled();
  });

  it("reads nothing for a role other than judge, even with a pull request", async () => {
    const d = deps(viewOf("CONFLICTING"));

    expect(await judgeConflictRefusal(d, "writer", "7")).toBeUndefined();
    expect(d.runner.run).not.toHaveBeenCalled();
  });
});

describe("session spawn posts the conflict send-back for every session", () => {
  it("posts the conflict for a product-lead session with the judge-role-check flag on", async () => {
    const { deps: checkout } = testHarness({
      files: {
        "/repo/.git/HEAD": "ref",
        "/repo/infra/environments/local/environment.yaml": overlay({
          "judge-role-check": true,
        }),
      },
    });
    const base = deps(viewOf("CONFLICTING"));
    const asLead = {
      ...base,
      fs: checkout.fs,
      bundleUrl: "file:///repo/skills/bin/harness.mjs",
      processes: {
        pid: 2,
        entry: async (pid: number) =>
          pid === 2
            ? { parent: 3, name: "node", program: "n" }
            : { parent: 0, name: "claude", program: "claude" },
        startValues: async () =>
          new Map([
            ["KORE_ROLE", "product-lead"],
            ["KORE_AGENT", "lead"],
          ]),
      },
    };

    const refusal = await judgeConflictRefusal(asLead, "judge", "7");

    expect(refusal).toEqual({ error: CONFLICT_TEXT, code: FAILED });
    expect(postsOf(base)).toHaveLength(1);
    expect(recordSendBackEvent).toHaveBeenCalledOnce();
  });
});
