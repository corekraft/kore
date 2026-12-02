import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Sender } from "../sender/index.js";
import { DecisionError } from "./decision.js";
import { renderVerdict, type Verdict, type Writer } from "./markers.js";
import {
  postedVerdictOf,
  type PostedVerdict,
  type VerdictPorts,
  type VerdictRecord,
} from "./verdict-ports.js";
import { postOnce } from "./verdict-once.js";

// postOnce is the unit: the verdict's renderer and the posted verdict's builder are mocked, so each test asserts
// what postOnce does with their results (ADR 0098). It is main's post (#2254): one comment, then one record, with no read of the issue's comments.

vi.mock("./markers.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markers.js")>()),
  renderVerdict: vi.fn(),
}));
vi.mock("./verdict-ports.js", () => ({ postedVerdictOf: vi.fn() }));

const DIGEST = "b".repeat(64);
const URL_OF_COMMENT =
  "https://github.com/corekraft/kore/issues/2241#issuecomment-7";
const RENDERED = "RENDERED VERDICT";
const SENDER: Sender = {
  command: "decision post verdict",
  session: { role: "challenger", name: "challenge-2254" },
};
const WRITER: Writer = {
  role: "challenger",
  session: "challenge-2254",
  model: "claude-haiku-5-5",
};
const VERDICT: Verdict = {
  brief: 2241,
  door: "one-way",
  counterArgument: "A sign-up cannot sit behind a flag.",
  escalates: false,
  outsideProduct: false,
  digest: DIGEST,
};
const EVENT: VerdictRecord = {
  number: 2241,
  door: "one-way",
  escalates: false,
  outsideProduct: false,
  role: "challenger",
  session: "challenge-2254",
  writerModel: "claude-haiku-5-5",
};

function portsFor() {
  const comment = vi.fn<VerdictPorts["comment"]>(() =>
    Promise.resolve(URL_OF_COMMENT),
  );
  const comments = vi.fn<VerdictPorts["comments"]>(() => Promise.resolve([]));
  const recorded = vi.fn<VerdictPorts["recorded"]>(() =>
    Promise.resolve(false),
  );
  const record = vi.fn<VerdictPorts["record"]>(() =>
    Promise.resolve({ ok: true as const }),
  );
  const ports: VerdictPorts = {
    env: {},
    brief: vi.fn<VerdictPorts["brief"]>(() => Promise.resolve("")),
    comment,
    comments,
    recorded,
    record,
  };
  return { ports, comment, comments, recorded, record };
}

const POSTED: PostedVerdict = {
  number: 2241,
  url: URL_OF_COMMENT,
  door: "one-way",
  escalates: false,
  outsideProduct: false,
  reused: false,
  session: "challenge-2254",
  digest: DIGEST,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(renderVerdict).mockReturnValue(RENDERED);
  vi.mocked(postedVerdictOf).mockReturnValue(POSTED);
});

describe("postOnce: the post main makes", () => {
  it("posts the rendered verdict once on the brief's issue, and returns it as posted now", async () => {
    const { ports, comment } = portsFor();

    const posted = await postOnce(ports, {
      sender: SENDER,
      writer: WRITER,
      verdict: VERDICT,
      event: EVENT,
    });

    expect(renderVerdict).toHaveBeenCalledWith(SENDER, WRITER, VERDICT);
    expect(comment).toHaveBeenCalledTimes(1);
    expect(comment).toHaveBeenCalledWith(2241, RENDERED);
    expect(postedVerdictOf).toHaveBeenCalledWith(
      EVENT,
      DIGEST,
      URL_OF_COMMENT,
      false,
    );
    expect(posted).toBe(POSTED);
  });

  it("records the event it is given once, and reads no comment on the issue", async () => {
    const { ports, record, comments, recorded } = portsFor();

    await postOnce(ports, {
      sender: SENDER,
      writer: WRITER,
      verdict: VERDICT,
      event: EVENT,
    });

    expect(record).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith(EVENT);
    expect(comments).not.toHaveBeenCalled();
    expect(recorded).not.toHaveBeenCalled();
  });

  it("refuses a record that fails with main's message, which says not to post it again", async () => {
    const { ports, record } = portsFor();
    vi.mocked(record).mockResolvedValueOnce({
      ok: false,
      message: "the ledger is full.",
    });

    await expect(
      postOnce(ports, {
        sender: SENDER,
        writer: WRITER,
        verdict: VERDICT,
        event: EVENT,
      }),
    ).rejects.toThrow(
      new DecisionError(
        `The verdict was posted at ${URL_OF_COMMENT}, but its event was not recorded: the ledger is full. Do not post it again.`,
      ),
    );
  });
});
