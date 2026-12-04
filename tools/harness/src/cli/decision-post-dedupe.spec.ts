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
