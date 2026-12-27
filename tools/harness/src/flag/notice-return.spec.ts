import { describe, expect, it, vi } from "vitest";
import {
  returnOnNotice,
  type OpenNotice,
  type ReturnComment,
  type ReturnGh,
  type ReturnOnNoticeInput,
  type ReturnOptions,
  type SeriesInput,
} from "./notice-return.js";

const APP = "kore";
const FLAG = "app-delivery";
const REVISION = 17;
const ROLLOUT_TICKET = 7001;
const NOW = "2026-12-19T06:00:00.000Z";
const LINE = "would return: flag app-delivery stage 2";
const LINE_MARKER = "would-return: kore app-delivery 2";

interface Fake {
  comments?: ReturnComment[];
  exitCode?: number;
  listFails?: Error;
}

function fakes(options: Fake = {}) {
  const comments = options.comments ?? [];
  const runReturn = vi.fn(async (_options: ReturnOptions) => {
    return options.exitCode ?? 0;
  });
  const listComments = vi.fn(async (_ticket: number) => {
    if (options.listFails) {
      throw options.listFails;
    }
    return [...comments];
  });
  const createComment = vi.fn(async (_ticket: number, body: string) => {
    const comment = { url: `comment-${comments.length + 1}`, body };
    comments.push(comment);
    return comment;
  });
  const gh: ReturnGh = { listComments, createComment };
  return { gh, runReturn, listComments, createComment };
}

function run(input: Partial<ReturnOnNoticeInput>, fake = fakes()) {
  const full: ReturnOnNoticeInput = {
    app: APP,
    revision: REVISION,
    rolloutTicket: ROLLOUT_TICKET,
    now: NOW,
    notice: undefined,
    series: { flag: FLAG, stage: 2, result: "absent" },
    ...input,
  };
  return returnOnNotice(full, fake.runReturn, fake.gh).then((result) => ({
    result,
    ...fake,
  }));
}

function openNotice(stage: number, minutesOpen = 0): OpenNotice {
  const opened = Date.parse(NOW) - minutesOpen * 60_000;
  return {
    flag: FLAG,
    stage,
    record_id: 42,
    opened_at: new Date(opened).toISOString(),
  };
}

function series(result: SeriesInput["result"], stage = 2): SeriesInput {
  return { flag: FLAG, stage, result };
}

function linesOf(body: unknown): string[] {
  return typeof body === "string" ? body.split("\n") : [];
}

describe("returnOnNotice calls return on an open notice", () => {
  it("calls return once for an open notice at stage 2, to the stage below it, closing that notice", async () => {
    const { runReturn } = await run({ notice: openNotice(2) });

    expect(runReturn).toHaveBeenCalledTimes(1);
    expect(runReturn.mock.calls[0]?.[0]).toEqual({
      app: APP,
      flag: FLAG,
      reason: expect.stringMatching(/\S/),
      "base-revision": REVISION,
      "to-stage": 1,
      "stage-record-id": 42,
    });
  });

  it.each([
    [0, false],
    [59, false],
    [61, true],
  ] as const)(
    "calls return once for a notice open %i minutes and sets overdue to %s",
    async (minutesOpen, overdue) => {
      const { result, runReturn } = await run({
        notice: openNotice(2, minutesOpen),
      });

      expect(runReturn).toHaveBeenCalledTimes(1);
      expect(result.returnCall).toEqual({ status: "returned", overdue });
    },
  );

  it("gives no return call for an open notice at stage 0", async () => {
    const { result, runReturn } = await run({ notice: openNotice(0) });

    expect(runReturn).not.toHaveBeenCalled();
    expect(result.returnCall).toBeUndefined();
  });

  it("reports return-failed with the exit code and makes exactly one call when return exits non-zero", async () => {
    const { result, runReturn } = await run(
      { notice: openNotice(2) },
      fakes({ exitCode: 3 }),
    );

    expect(runReturn).toHaveBeenCalledTimes(1);
    expect(result.returnCall).toEqual({
      status: "return-failed",
      exitCode: 3,
      overdue: false,
    });
  });
});

describe("returnOnNotice writes the would return line", () => {
  it("writes one comment on the rollout ticket for a failed series, with the line and its marker", async () => {
    const { createComment } = await run({ series: series("failed") });

    expect(createComment).toHaveBeenCalledTimes(1);
    expect(createComment.mock.calls[0]?.[0]).toBe(ROLLOUT_TICKET);
    const lines = linesOf(createComment.mock.calls[0]?.[1]);
    expect(lines).toContain(LINE);
    expect(lines).toContain(LINE_MARKER);
  });

  it("writes no second line when a second run sees the same failed series", async () => {
    const fake = fakes();
    await run({ series: series("failed") }, fake);
    const second = await run({ series: series("failed") }, fake);

    expect(fake.createComment).toHaveBeenCalledTimes(1);
    expect(second.result.wouldReturn).toBeUndefined();
  });

  it("writes no comment when an existing comment already marks the series", async () => {
    const existing = { url: "comment-0", body: `${LINE}\n\n${LINE_MARKER}\n` };
    const { result, createComment } = await run(
      { series: series("failed") },
      fakes({ comments: [existing] }),
    );

    expect(createComment).not.toHaveBeenCalled();
    expect(result.wouldReturn).toBeUndefined();
  });

  it("writes its own line for the same flag at another stage on the same ticket", async () => {
    const existing = { url: "comment-0", body: `${LINE}\n\n${LINE_MARKER}\n` };
    const { createComment } = await run(
      { series: series("failed", 3) },
      fakes({ comments: [existing] }),
    );

    expect(createComment).toHaveBeenCalledTimes(1);
    expect(linesOf(createComment.mock.calls[0]?.[1])).toContain(
      "would-return: kore app-delivery 3",
    );
  });

  it.each(["passed", "absent"] as const)(
    "writes no comment when the series is %s",
    async (result) => {
      const { createComment } = await run({ series: series(result) });

      expect(createComment).not.toHaveBeenCalled();
    },
  );

  it("lists the comments of the rollout ticket before it writes", async () => {
    const { listComments, createComment } = await run({
      series: series("failed"),
    });

    expect(listComments).toHaveBeenCalledWith(ROLLOUT_TICKET);
    expect(listComments.mock.invocationCallOrder[0]).toBeLessThan(
      createComment.mock.invocationCallOrder[0] ?? Infinity,
    );
  });

  it("stops before it writes when the list of comments fails", async () => {
    const failure = new Error("gh issue view exited with code 1");
    const fake = fakes({ listFails: failure });

    await expect(run({ series: series("failed") }, fake)).rejects.toBe(failure);
    expect(fake.createComment).not.toHaveBeenCalled();
  });
});

describe("returnOnNotice keeps the return call and the line apart", () => {
  it("gives one return call and one line for an open notice at stage 2 with a failed series", async () => {
    const { result, runReturn, createComment } = await run({
      notice: openNotice(2),
      series: series("failed"),
    });

    expect(runReturn).toHaveBeenCalledTimes(1);
    expect(createComment).toHaveBeenCalledTimes(1);
    expect(result.returnCall?.status).toBe("returned");
  });

  it("gives one line and no return call for a failed series with no open notice", async () => {
    const { runReturn, createComment } = await run({
      series: series("failed"),
    });

    expect(runReturn).not.toHaveBeenCalled();
    expect(createComment).toHaveBeenCalledTimes(1);
  });

  it.each(["absent", "passed"] as const)(
    "gives one return call and no line for an open notice when the series is %s",
    async (result) => {
      const { runReturn, createComment } = await run({
        notice: openNotice(2),
        series: series(result),
      });

      expect(runReturn).toHaveBeenCalledTimes(1);
      expect(createComment).not.toHaveBeenCalled();
    },
  );

  it.each(["absent", "passed"] as const)(
    "makes no return call and writes no line for no open notice when the series is %s",
    async (result) => {
      const { runReturn, createComment } = await run({
        series: series(result),
      });

      expect(runReturn).not.toHaveBeenCalled();
      expect(createComment).not.toHaveBeenCalled();
    },
  );

  it("writes the line for a failed series even when return exits non-zero", async () => {
    const { result, createComment } = await run(
      { notice: openNotice(2), series: series("failed") },
      fakes({ exitCode: 3 }),
    );

    expect(result.returnCall?.status).toBe("return-failed");
    expect(createComment).toHaveBeenCalledTimes(1);
  });

  it("gives no return call for an open notice at stage 0 and still writes the line for a failed series", async () => {
    const { runReturn, createComment } = await run({
      notice: openNotice(0),
      series: series("failed"),
    });

    expect(runReturn).not.toHaveBeenCalled();
    expect(createComment).toHaveBeenCalledTimes(1);
  });
});
