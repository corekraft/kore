import { describe, expect, it, vi } from "vitest";
import {
  hasSentBack,
  approvedAfter,
  readPr,
  sendBackBody,
  sentBackAt,
  trustOf,
} from "../judge/index.js";
import { APPROVAL_REFUSAL, signedBody } from "../sender/index.js";
import { JUDGE_ENV, REPO, ROOT, prView } from "./judge-command-support.js";
import {
  LOGGED_AT,
  refusalOf,
  sendBackOf,
} from "./judge-send-back-commands-support.js";
import { sendBackCommand } from "./judge-send-back-commands.js";
import { trailFor } from "./judge-verdict.js";
import { readTextOption } from "./text-option.js";

vi.mock("./judge-owner.js", () => ({
  ownerLoginFor: vi.fn(async () => "junners"),
}));
vi.mock("../judge/index.js", async () => ({
  ...(await vi.importActual<typeof import("../judge/send-back.js")>(
    "../judge/send-back.js",
  )),
  ...(await vi.importActual<typeof import("../judge/send-back-record.js")>(
    "../judge/send-back-record.js",
  )),
  JudgeError: class extends Error {},
  hasSentBack: vi.fn(),
  approvedAfter: vi.fn(() => false),
  readPr: vi.fn(),
  requireJudge: vi.fn(async () => undefined),
  sendBackBody: vi.fn(),
  sentBackAt: vi.fn(() => undefined),
  trustOf: vi.fn(() => Promise.resolve(undefined)),
}));
vi.mock("./judge-verdict.js", () => ({
  trailFor: vi.fn(async () => ({ approvals: [], sendBacks: [] })),
  carryLines: vi.fn(() => ""),
  carryJson: vi.fn(() => ({})),
}));
vi.mock("../sender/index.js", () => ({
  APPROVAL_REFUSAL:
    'The body has a line of guardrail approval syntax, "approve <rule>:...", which only a person may write. Remove that line and rerun.',
  signedBody: vi.fn(),
  withoutSender: vi.fn((body: string) => body),
}));
vi.mock("../marker-author/index.js", async () => ({
  ...(await vi.importActual<typeof import("../marker-author/trust.js")>(
    "../marker-author/trust.js",
  )),
  markerAuthorsOn: vi.fn(),
  ownerTrustOf: vi.fn(),
}));
vi.mock("../ledger/index.js", async () => ({
  ...(await vi.importActual<typeof import("../ledger/schema-send-back.js")>(
    "../ledger/schema-send-back.js",
  )),
  DEFAULT_LEDGER: ".kore/state/ledger.jsonl",
  Ledger: vi.fn(),
  LedgerPin: vi.fn(),
}));
vi.mock("../runtime/index.js", () => ({ bundleMainRoot: vi.fn() }));
vi.mock("../flow/index.js", async () => ({
  ...((await vi.importActual("../flow/cost.js")) as Record<string, unknown>),
}));
vi.mock("./judge-shared.js", () => ({
  failed: vi.fn(),
  openJudgeLedger: vi.fn(),
  prNumber: vi.fn(),
  repoOf: vi.fn(),
}));
vi.mock("./judge-target.js", () => ({ appModeOf: vi.fn() }));
vi.mock("./text-option.js", () => ({ readTextOption: vi.fn() }));

describe("judge send-back checks the reason with the owner trust, so an outside comment does not count", () => {
  it("passes the owner trust and the view with the outside comment to hasSentBack", async () => {
    const { context } = sendBackOf();
    const outside = {
      body: "too slow",
      createdAt: "2026-12-24T00:00:00Z",
      author: "someone",
      type: "User",
    };
    const view = prView({ comments: [outside] });
    vi.mocked(readPr).mockResolvedValue(view);
    vi.mocked(trustOf).mockResolvedValue({ owner: "junners" });

    await sendBackCommand.run(context);

    expect(hasSentBack).toHaveBeenCalledWith(view, expect.any(String), {
      owner: "junners",
    });
  });

  it("prints the left-out notice for a send-back from an outside account", async () => {
    const { context } = sendBackOf();
    const stderr = vi.spyOn(context.deps, "stderr");
    const outside = {
      body: "Sent back by the judge: too slow",
      createdAt: "2026-12-24T00:00:00Z",
      author: "someone",
      type: "User",
    };
    vi.mocked(readPr).mockResolvedValue(prView({ comments: [outside] }));
    vi.mocked(trustOf).mockResolvedValue({ owner: "junners" });

    await sendBackCommand.run(context);

    expect(stderr).toHaveBeenCalledWith(
      "Left out 1 comment on PR #42 that starts like a send-back, because its author is not trusted (marker-known-authors).\n",
    );
  });
});

describe("judge send-back reads the time of an earlier send-back with the owner trust", () => {
  it("passes the owner trust to sentBackAt when the reason is already on the head", async () => {
    const { context } = sendBackOf();
    vi.mocked(hasSentBack).mockReturnValue(true);
    vi.mocked(trustOf).mockResolvedValue({ owner: "junners" });

    await sendBackCommand.run(context);

    expect(sentBackAt).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      { owner: "junners" },
    );
  });
});

describe("judge send-back posts the reason", () => {
  it("posts the signed reason on the PR and records a send-back event named by its head", async () => {
    const { context, run, stdout, write } = sendBackOf();
    vi.mocked(hasSentBack).mockReturnValue(false);

    expect(await sendBackCommand.run(context)).toBe(0);
    expect(signedBody).toHaveBeenCalledWith(
      JUDGE_ENV,
      "judge send-back",
      "BODY",
    );
    expect(sendBackBody).toHaveBeenCalledWith("too slow", "abcdef1234");
    expect(run.mock.calls).toEqual([
      [
        "gh",
        ["pr", "comment", "42", "--repo", REPO, "--body", "SIGNED"],
        { cwd: ROOT },
      ],
    ]);
    expect(write.mock.calls).toEqual([
      [
        {
          source: "github",
          kind: "send-back",
          occurredAt: LOGGED_AT,
          number: 42,
          label: "too slow @abcdef1",
          category: "failed-check",
        },
      ],
    ]);
    expect(stdout).toHaveBeenCalledWith(
      "PR #42: sent back with the reason on the queue\n",
    );
  });

  it.each([
    ["declaration", "no declaration"],
    ["wrong-statement", "ADR status contradicts itself"],
  ])(
    "records a %s send-back named by its head, and posts the reason only on the PR",
    async (category, reason) => {
      const { context, run, write } = sendBackOf({
        options: { reason, category },
      });
      vi.mocked(readTextOption).mockResolvedValue({ text: reason });
      vi.mocked(hasSentBack).mockReturnValue(false);

      expect(await sendBackCommand.run(context)).toBe(0);
      expect(run).toHaveBeenCalledTimes(1);
      expect(write).toHaveBeenCalledWith(
        expect.objectContaining({
          number: 42,
          label: `${reason} @abcdef1`,
          category,
        }),
      );
    },
  );

  it("does not post the same reason twice, but still records it once", async () => {
    const { context, run, write } = sendBackOf();
    vi.mocked(hasSentBack).mockReturnValue(true);

    expect(await sendBackCommand.run(context)).toBe(0);
    expect(run).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledTimes(1);
  });
});

describe("judge send-back posts a reason again after a judge approval", () => {
  it("posts the same reason again when the judge approved the head after that send-back", async () => {
    const { context, run } = sendBackOf();
    const trail = { approvals: [], sendBacks: [] };
    vi.mocked(hasSentBack).mockReturnValue(true);
    vi.mocked(sentBackAt).mockReturnValue("2026-01-02T04:00:00Z");
    vi.mocked(trailFor).mockResolvedValue(trail);
    vi.mocked(approvedAfter).mockReturnValue(true);

    expect(await sendBackCommand.run(context)).toBe(0);
    expect(approvedAfter).toHaveBeenCalledWith(
      trail,
      "abcdef1234",
      "2026-01-02T04:00:00Z",
    );
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("does not post again while the identical send-back is still newer than every judge approval", async () => {
    const { context, run } = sendBackOf();
    vi.mocked(hasSentBack).mockReturnValue(true);
    vi.mocked(approvedAfter).mockReturnValue(false);

    expect(await sendBackCommand.run(context)).toBe(0);
    expect(run).not.toHaveBeenCalled();
  });
});

describe("judge send-back takes the reason from --reason-file", () => {
  it("posts the reason read from --reason-file, trimmed, and records it as --reason would", async () => {
    const { context, run, write } = sendBackOf({
      options: { "reason-file": "reason.md", category: "failed-check" },
    });
    vi.mocked(readTextOption).mockResolvedValue({ text: "  too slow\n" });
    vi.mocked(hasSentBack).mockReturnValue(false);

    expect(await sendBackCommand.run(context)).toBe(0);
    expect(readTextOption).toHaveBeenCalledWith(
      expect.objectContaining({ name: "reason" }),
      { inline: undefined, file: "reason.md" },
      expect.anything(),
    );
    expect(sendBackBody).toHaveBeenCalledWith("too slow", "abcdef1234");
    expect(run).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(
      expect.objectContaining({
        number: 42,
        label: "too slow @abcdef1",
        category: "failed-check",
      }),
    );
  });
});

describe("judge send-back records the reason", () => {
  it("records nothing when the newest send-back already carries this label and category", async () => {
    const { context, run, write } = sendBackOf({
      listed: [
        { number: 42, label: "too slow @abcdef1", category: "failed-check" },
      ],
    });
    vi.mocked(hasSentBack).mockReturnValue(true);

    expect(await sendBackCommand.run(context)).toBe(0);
    expect(run).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it("records a send-back when only the category differs from the newest on the same head", async () => {
    const { context, write } = sendBackOf({
      options: { reason: "too slow", category: "rule-break" },
      listed: [
        { number: 42, label: "too slow @abcdef1", category: "failed-check" },
      ],
    });
    vi.mocked(hasSentBack).mockReturnValue(true);

    expect(await sendBackCommand.run(context)).toBe(0);
    expect(write.mock.calls[0]?.[0]).toMatchObject({
      label: "too slow @abcdef1",
      category: "rule-break",
    });
  });

  it("truncates a long reason to 100 characters, keeping the head suffix, and flattens control characters", async () => {
    const { context, write } = sendBackOf({
      options: { reason: "x", category: "other" },
    });
    vi.mocked(readTextOption).mockResolvedValue({
      text: `a\tb\n${"x".repeat(200)}`,
    });
    vi.mocked(hasSentBack).mockReturnValue(true);

    expect(await sendBackCommand.run(context)).toBe(0);
    const label = write.mock.calls[0]?.[0].label ?? "";
    expect(label.length).toBe(100);
    expect(label.startsWith("a b x")).toBe(true);
    expect(label.endsWith("… @abcdef1")).toBe(true);
  });
});

describe("judge send-back refuses guardrail approval syntax", () => {
  it.each([
    ["--reason", { reason: "Looks wrong.", category: "other" }],
    ["--reason-file", { "reason-file": "reason.md", category: "other" }],
  ])(
    "posts nothing and records nothing when the reason from %s is refused as approval syntax",
    async (_, options) => {
      const { context, run, write } = sendBackOf({ options });
      vi.mocked(readTextOption).mockResolvedValue({
        text: "Looks wrong.\napprove judge-checklist:audit>enforce\n",
      });
      vi.mocked(hasSentBack).mockReturnValue(false);
      vi.mocked(signedBody).mockReturnValue({ error: APPROVAL_REFUSAL });

      expect(await sendBackCommand.run(context)).toBe(1);
      expect(sendBackBody).toHaveBeenCalledWith(
        "Looks wrong.\napprove judge-checklist:audit>enforce",
        "abcdef1234",
      );
      expect(refusalOf()).toBe(APPROVAL_REFUSAL);
      expect(run).not.toHaveBeenCalled();
      expect(write).not.toHaveBeenCalled();
    },
  );
});
