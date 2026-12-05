import { describe, expect, it, vi } from "vitest";
import { contextWith, fakeLedger } from "./command-support.js";
import { dedupePorts, roundPorts } from "./decision-post-dedupe.js";

function setup(...results: { code: number; stdout: string }[]) {
  const run = vi.fn((_command: string, _args: readonly string[]) =>
    Promise.resolve({ stderr: "boom", ...(results.shift() ?? results[0]!) }),
  );
  return { run, context: contextWith({ runner: { run } }, {}) };
}

const issue = {
  number: 3253,
  url: "https://example.com/3253",
  title: "t",
  body: "b",
};

describe("dedupePorts", () => {
  it("lists the open shape:decision issues", async () => {
    const { run, context } = setup({
      code: 0,
      stdout: JSON.stringify([issue]),
    });

    expect(
      await dedupePorts(context, "/repo", fakeLedger().ledger).openBriefs(),
    ).toEqual({
      issues: [issue],
    });
    expect(run.mock.calls[0]?.[1]).toEqual(
      expect.arrayContaining(["--state", "open", "shape:decision"]),
    );
  });

  it.each([
    { code: 1, stdout: "" },
    { code: 0, stdout: "{}" },
  ])("reports a list it cannot read (%o)", async (result) => {
    const { context } = setup(result);

    expect(
      await dedupePorts(context, "/repo", fakeLedger().ledger).openBriefs(),
    ).toHaveProperty("error");
  });

  it("closes an open brief with the comment", async () => {
    const { run, context } = setup(
      { code: 0, stdout: '{"state":"OPEN"}' },
      { code: 0, stdout: "" },
    );

    expect(
      await dedupePorts(context, "/repo", fakeLedger().ledger).closeBrief(
        3253,
        "why",
      ),
    ).toEqual({ ok: true });
    expect(run.mock.calls[1]?.[1]).toEqual([
      "issue",
      "close",
      "3253",
      "--comment",
      "why",
    ]);
  });

  it("leaves a closed brief alone", async () => {
    const { run, context } = setup({ code: 0, stdout: '{"state":"CLOSED"}' });

    expect(
      await dedupePorts(context, "/repo", fakeLedger().ledger).closeBrief(
        3253,
        "why",
      ),
    ).toEqual({ ok: true });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("reports a failed close", async () => {
    const { context } = setup(
      { code: 0, stdout: '{"state":"OPEN"}' },
      { code: 1, stdout: "" },
    );

    expect(
      await dedupePorts(context, "/repo", fakeLedger().ledger).closeBrief(
        3253,
        "why",
      ),
    ).toEqual({ ok: false, message: "boom" });
  });
});

describe("dependency links", () => {
  const ports = (context: ReturnType<typeof setup>["context"]) =>
    dedupePorts(context, "/repo", fakeLedger().ledger);

  it("lists the open issues an issue blocks, one URL for each", async () => {
    const { run, context } = setup({
      code: 0,
      stdout:
        "https://github.com/o/r/issues/1\nhttps://github.com/o/r/issues/2\n",
    });

    expect(await ports(context).dependentsOf(3253)).toEqual({
      dependents: [
        "https://github.com/o/r/issues/1",
        "https://github.com/o/r/issues/2",
      ],
    });
    expect(run.mock.calls[0]?.[1]).toEqual([
      "api",
      "--paginate",
      "repos/{owner}/{repo}/issues/3253/dependencies/blocking",
      "--jq",
      '.[] | select(.state == "open") | .html_url',
    ]);
  });

  it("reports dependents it cannot read", async () => {
    const { context } = setup({ code: 1, stdout: "" });

    expect(await ports(context).dependentsOf(3253)).toEqual({ error: "boom" });
  });

  it("adds the blocker by its database id, in the dependent's repository", async () => {
    const { run, context } = setup(
      { code: 0, stdout: "987654\n" },
      { code: 0, stdout: "" },
    );

    expect(
      await ports(context).addBlocker("https://github.com/o/r/issues/7", 3255),
    ).toEqual({ ok: true });
    expect(run.mock.calls.map((call) => call[1])).toEqual([
      ["api", "repos/{owner}/{repo}/issues/3255", "--jq", ".id"],
      [
        "api",
        "--method",
        "POST",
        "repos/o/r/issues/7/dependencies/blocked_by",
        "-F",
        "issue_id=987654",
      ],
    ]);
  });

  it.each([
    [[{ code: 1, stdout: "" }]],
    [
      [
        { code: 0, stdout: "987654" },
        { code: 1, stdout: "" },
      ],
    ],
  ])("reports a link it cannot add (%o)", async (results) => {
    const { context } = setup(...results);

    expect(
      await ports(context).addBlocker("https://github.com/o/r/issues/7", 3255),
    ).toEqual({ ok: false, message: "boom" });
  });
});

describe("roundPorts", () => {
  it("reads from the ledger the briefs a brief supersedes", async () => {
    const { ledger, list } = fakeLedger();
    list.mockResolvedValue({
      events: [
        { number: 10, supersedes: 9 },
        { number: 11, supersedes: 7 },
      ],
      skipped: 0,
    } as unknown as Awaited<ReturnType<typeof list>>);

    expect(await roundPorts(ledger, vi.fn()).supersededBy(10)).toEqual([9]);
    expect(list).toHaveBeenCalledWith({ kind: "decision.superseded" });
  });

  it("reads the ledger once for every brief asked about, across ports built on it", async () => {
    const { ledger, list } = fakeLedger([
      { number: 10, supersedes: 9 },
      { number: 9, supersedes: 8 },
    ]);

    expect(await roundPorts(ledger, vi.fn()).supersededBy(10)).toEqual([9]);
    expect(await roundPorts(ledger, vi.fn()).supersededBy(9)).toEqual([8]);
    expect(await roundPorts(ledger, vi.fn()).supersededBy(8)).toEqual([]);
    expect(list).toHaveBeenCalledTimes(1);
  });
});

describe("supersessionRecorded", () => {
  it("is true only for the same brief and earlier brief pair", async () => {
    const { ledger } = fakeLedger([{ number: 10, supersedes: 9 }]);
    const { context } = setup({ code: 0, stdout: "" });
    const ports = dedupePorts(context, "/repo", ledger);

    expect(await ports.supersessionRecorded(10, 9)).toBe(true);
    expect(await ports.supersessionRecorded(10, 8)).toBe(false);
  });
});
