import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  mirrorReturnNotice,
  type ReturnNotice,
  type RolloutComment,
  type RolloutGh,
} from "./notice-mirror.js";

const ROLLOUT_TICKET = 7001;
const NOTICE: ReturnNotice = {
  flag: "app-delivery",
  stage: "percentage",
  record_id: 42,
  opened_at: "2026-12-18T21:44:20-07:00",
};
const OTHER_RECORD_NOTICE: ReturnNotice = { ...NOTICE, record_id: 43 };
const NOTICE_MARKER = "return-notice: app-delivery percentage 42";

function statefulGh(existing: RolloutComment[] = []) {
  const comments = [...existing];
  const listComments = vi.fn(async (_ticket: number) => [...comments]);
  const createComment = vi.fn(async (_ticket: number, body: string) => {
    const comment: RolloutComment = {
      url: `https://github.com/corekraft/kore/issues/${ROLLOUT_TICKET}#comment-${comments.length + 1}`,
      body,
    };
    comments.push(comment);
    return comment;
  });
  const gh: RolloutGh = { listComments, createComment };
  return { gh, listComments, createComment };
}

function commentWith(marker: string): RolloutComment {
  return {
    url: `https://github.com/corekraft/kore/issues/${ROLLOUT_TICKET}#comment-0`,
    body: `For the flag owner role.\n\n${marker}\n`,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("mirrorReturnNotice writes the comment", () => {
  it("writes one comment on the rollout ticket for a notice that no comment marks", async () => {
    const { gh, createComment } = statefulGh();

    const written = await mirrorReturnNotice(NOTICE, ROLLOUT_TICKET, gh);

    expect(createComment).toHaveBeenCalledTimes(1);
    expect(createComment.mock.calls[0]?.[0]).toBe(ROLLOUT_TICKET);
    expect(written?.body).toBe(createComment.mock.calls[0]?.[1]);
  });

  it("names the flag, the stage and the record id in the comment", async () => {
    const { gh, createComment } = statefulGh();

    await mirrorReturnNotice(NOTICE, ROLLOUT_TICKET, gh);

    const body = createComment.mock.calls[0]?.[1] ?? "";
    expect(body).toContain("app-delivery");
    expect(body).toContain("percentage");
    expect(body).toContain("42");
  });

  it("writes the line that addresses the flag owner role", async () => {
    const { gh, createComment } = statefulGh();

    await mirrorReturnNotice(NOTICE, ROLLOUT_TICKET, gh);

    const lines = (createComment.mock.calls[0]?.[1] ?? "").split("\n");
    expect(lines).toContain("For the flag owner role.");
  });

  it("writes the marker line of the notice into the comment", async () => {
    const { gh, createComment } = statefulGh();

    await mirrorReturnNotice(NOTICE, ROLLOUT_TICKET, gh);

    const lines = (createComment.mock.calls[0]?.[1] ?? "").split("\n");
    expect(lines).toContain(NOTICE_MARKER);
  });
});

describe("mirrorReturnNotice repeats and other notices", () => {
  it("writes no second comment when a second call mirrors the same notice", async () => {
    const { gh, createComment } = statefulGh();

    await mirrorReturnNotice(NOTICE, ROLLOUT_TICKET, gh);
    const second = await mirrorReturnNotice(NOTICE, ROLLOUT_TICKET, gh);

    expect(createComment).toHaveBeenCalledTimes(1);
    expect(second).toBeUndefined();
  });

  it("writes no comment when an existing comment already marks the notice", async () => {
    const { gh, createComment } = statefulGh([commentWith(NOTICE_MARKER)]);

    const written = await mirrorReturnNotice(NOTICE, ROLLOUT_TICKET, gh);

    expect(createComment).not.toHaveBeenCalled();
    expect(written).toBeUndefined();
  });

  it("writes its own comment for a notice of another record id on the same ticket", async () => {
    const { gh, createComment } = statefulGh([commentWith(NOTICE_MARKER)]);

    const written = await mirrorReturnNotice(
      OTHER_RECORD_NOTICE,
      ROLLOUT_TICKET,
      gh,
    );

    expect(createComment).toHaveBeenCalledTimes(1);
    expect(written?.body).toContain(
      "return-notice: app-delivery percentage 43",
    );
  });

  it("does not take a marker of a longer record id for the same notice", async () => {
    const { gh, createComment } = statefulGh([
      commentWith("return-notice: app-delivery percentage 420"),
    ]);

    await mirrorReturnNotice(NOTICE, ROLLOUT_TICKET, gh);

    expect(createComment).toHaveBeenCalledTimes(1);
  });
});

describe("mirrorReturnNotice reads before it writes", () => {
  it("lists the comments of the rollout ticket before it writes", async () => {
    const { gh, listComments, createComment } = statefulGh();

    await mirrorReturnNotice(NOTICE, ROLLOUT_TICKET, gh);

    expect(listComments).toHaveBeenCalledWith(ROLLOUT_TICKET);
    expect(listComments.mock.invocationCallOrder[0]).toBeLessThan(
      createComment.mock.invocationCallOrder[0] ?? Infinity,
    );
  });

  it("stops before it writes when the list of comments fails", async () => {
    const failure = new Error("gh issue view exited with code 1");
    const listComments = vi.fn(async (_ticket: number) => {
      throw failure;
    });
    const createComment = vi.fn(
      async (_ticket: number, body: string): Promise<RolloutComment> => ({
        url: "",
        body,
      }),
    );
    const gh: RolloutGh = { listComments, createComment };

    await expect(mirrorReturnNotice(NOTICE, ROLLOUT_TICKET, gh)).rejects.toBe(
      failure,
    );
    expect(createComment).not.toHaveBeenCalled();
  });

  it("writes a comment that names no rule", async () => {
    const { gh, createComment } = statefulGh();

    await mirrorReturnNotice(NOTICE, ROLLOUT_TICKET, gh);

    expect(createComment.mock.calls[0]?.[1]).not.toMatch(/rule/i);
  });
});
