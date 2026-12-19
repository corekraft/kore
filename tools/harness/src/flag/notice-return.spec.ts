import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  returnOnNotice,
  type OpenNotice,
  type ReturnComment,
  type ReturnGh,
  type ReturnOptions,
  type SeriesInput,
} from "./notice-return.js";

const APP = "kore";
const FLAG = "app-delivery";
const REVISION = 17;
const ROLLOUT_TICKET = 7001;
const NOW = "2026-12-19T06:00:00.000Z";
const MINUTE_MS = 60_000;
const LINE = "would return: flag app-delivery stage 2";
const LINE_MARKER = "would-return: kore app-delivery 2";

function openNotice(stage: number, minutesOpen = 0): OpenNotice {
  const opened = Date.parse(NOW) - minutesOpen * MINUTE_MS;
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

function commentWith(marker: string): ReturnComment {
  return {
    url: `https://github.com/corekraft/kore/issues/${ROLLOUT_TICKET}#comment-0`,
    body: `would return: flag app-delivery stage 3\n\n${marker}\n`,
  };
}

interface RunOptions {
  notice?: OpenNotice;
  series?: SeriesInput;
  exitCode?: number;
  comments?: ReturnComment[];
}

async function run(options: RunOptions = {}) {
  const comments = options.comments ?? [];
  const runReturn = vi.fn(async (_options: ReturnOptions) => {
    return options.exitCode ?? 0;
  });
  const listComments = vi.fn(async (_ticket: number) => [...comments]);
  const createComment = vi.fn(async (_ticket: number, body: string) => {
    const comment: ReturnComment = {
      url: `https://github.com/corekraft/kore/issues/${ROLLOUT_TICKET}#comment-${comments.length + 1}`,
      body,
    };
    comments.push(comment);
    return comment;
  });
  const gh: ReturnGh = { listComments, createComment };
  const result = await returnOnNotice(
    {
      app: APP,
      revision: REVISION,
      rolloutTicket: ROLLOUT_TICKET,
      now: NOW,
      notice: options.notice,
      series: options.series ?? series("absent"),
    },
    runReturn,
    gh,
  );
  return { result, runReturn, listComments, createComment };
}

function linesOf(createComment: { mock: { calls: unknown[][] } }): string[] {
  const body = createComment.mock.calls[0]?.[1];
  return typeof body === "string" ? body.split("\n") : [];
}

beforeEach(() => {
  vi.clearAllMocks();
});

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
    const { result, runReturn } = await run({
      notice: openNotice(2),
      exitCode: 3,
    });

    expect(runReturn).toHaveBeenCalledTimes(1);
    expect(result.returnCall).toEqual({
      status: "return-failed",
      exitCode: 3,
      overdue: false,
    });
  });
});

describe("returnOnNotice writes the would return line", () => {
  it("writes one comment on the rollout ticket for a failed series, naming the flag and the stage", async () => {
    const { createComment } = await run({ series: series("failed") });

    expect(createComment).toHaveBeenCalledTimes(1);
    expect(createComment.mock.calls[0]?.[0]).toBe(ROLLOUT_TICKET);
    expect(linesOf(createComment)).toContain(LINE);
  });

  it("writes the marker line of the series into the comment", async () => {
    const { createComment } = await run({ series: series("failed") });

    expect(linesOf(createComment)).toContain(LINE_MARKER);
  });

  it("writes no second line when a second run sees the same failed series", async () => {
    const comments: ReturnComment[] = [];
    await run({ series: series("failed"), comments });
    const second = await run({ series: series("failed"), comments });

    expect(second.createComment).not.toHaveBeenCalled();
    expect(second.result.wouldReturn).toBeUndefined();
  });

  it("writes no comment when an existing comment already marks the series", async () => {
    const { result, createComment } = await run({
      series: series("failed"),
      comments: [commentWith(LINE_MARKER)],
    });

    expect(createComment).not.toHaveBeenCalled();
    expect(result.wouldReturn).toBeUndefined();
  });
});

describe("returnOnNotice reads the ticket before it writes the line", () => {
  it("writes its own line for the same flag at another stage on the same ticket", async () => {
    const { createComment } = await run({
      series: series("failed", 3),
      comments: [commentWith(LINE_MARKER)],
    });

    expect(createComment).toHaveBeenCalledTimes(1);
    expect(linesOf(createComment)).toContain(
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
    const runReturn = vi.fn(async (_options: ReturnOptions) => 0);
    const listComments = vi.fn(async (_ticket: number) => {
      throw failure;
    });
    const createComment = vi.fn(
      async (_ticket: number, body: string): Promise<ReturnComment> => ({
        url: "",
        body,
      }),
    );
    const gh: ReturnGh = { listComments, createComment };

    await expect(
      returnOnNotice(
        {
          app: APP,
          revision: REVISION,
          rolloutTicket: ROLLOUT_TICKET,
          now: NOW,
          notice: undefined,
          series: series("failed"),
        },
        runReturn,
        gh,
      ),
    ).rejects.toBe(failure);
    expect(createComment).not.toHaveBeenCalled();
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
    const { result, createComment } = await run({
      notice: openNotice(2),
      series: series("failed"),
      exitCode: 3,
    });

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
