import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Sender } from "../sender/index.js";
import { DecisionError } from "./decision.js";
import {
  parseVerdict,
  renderVerdict,
  type Verdict,
  type Writer,
} from "./markers.js";
import type {
  IssueComment,
  VerdictPorts,
  VerdictRecord,
} from "./verdict-ports.js";
import { postOrResume, type VerdictToPost } from "./verdict-rerun.js";

// postOrResume is the unit: the markers' verdict reader and renderer are mocked, and the ports are fakes, so each
// test asserts what it posts and records for a verdict that is new, already on record, or already on the issue (ADR 0098).

vi.mock("./markers.js", () => ({
  parseVerdict: vi.fn(),
  renderVerdict: vi.fn(),
}));

const URL = "https://github.com/corekraft/kore/issues/2241#issuecomment-5";
const ON_ISSUE = "https://github.com/corekraft/kore/issues/2241#issuecomment-4";
const DIGEST = "a".repeat(64);
const SENDER: Sender = {
  command: "decision post verdict",
  session: { role: "challenger", name: "challenge-2252" },
};
const WRITER: Writer = {
  role: "challenger",
  session: "challenge-2252",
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
  session: "challenge-2252",
  writerModel: "claude-haiku-5-5",
  digest: DIGEST,
};
const TO_POST: VerdictToPost = {
  sender: SENDER,
  writer: WRITER,
  verdict: VERDICT,
  event: EVENT,
};

function portsFor(comments: readonly IssueComment[] = []) {
  const brief = vi.fn<VerdictPorts["brief"]>(() => Promise.resolve(""));
  const commentsPort = vi.fn<VerdictPorts["comments"]>(() =>
    Promise.resolve(comments),
  );
  const comment = vi.fn<VerdictPorts["comment"]>(() => Promise.resolve(URL));
  const recorded = vi.fn<VerdictPorts["recorded"]>(() =>
    Promise.resolve(false),
  );
  const record = vi.fn<VerdictPorts["record"]>(() =>
    Promise.resolve({ ok: true as const }),
  );
  const ports: VerdictPorts = {
    env: {},
    brief,
    comments: commentsPort,
    comment,
    recorded,
    record,
  };
  return { ports, comment, recorded, record };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(renderVerdict).mockReturnValue("RENDERED VERDICT");
  vi.mocked(parseVerdict).mockReturnValue(undefined);
});

describe("postOrResume: a verdict not yet on the issue", () => {
  it("posts the rendered verdict, records decision.verdict, and reports it as posted now", async () => {
    const { ports, comment, record } = portsFor();

    const posted = await postOrResume(ports, TO_POST);

    expect(comment).toHaveBeenCalledWith(2241, "RENDERED VERDICT");
    expect(record).toHaveBeenCalledWith(EVENT);
    expect(posted).toEqual({
      number: 2241,
      url: URL,
      door: "one-way",
      escalates: false,
      outsideProduct: false,
      reused: false,
      session: "challenge-2252",
      digest: DIGEST,
    });
  });
});

describe("postOrResume: the same verdict already on the issue", () => {
  const ON_THE_ISSUE: IssueComment = { body: "a verdict", url: ON_ISSUE };

  beforeEach(() => {
    vi.mocked(parseVerdict).mockReturnValue({
      writer: WRITER,
      verdict: VERDICT,
    });
  });

  it("posts nothing and records nothing when decision.verdict is already in the ledger", async () => {
    const { ports, comment, record, recorded } = portsFor([ON_THE_ISSUE]);
    recorded.mockResolvedValueOnce(true);

    const posted = await postOrResume(ports, TO_POST);

    expect(comment).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
    expect(posted).toMatchObject({ url: ON_ISSUE, reused: true });
  });

  it("records decision.verdict from the verdict on the issue when the ledger lacks it, and posts nothing", async () => {
    const { ports, comment, record, recorded } = portsFor([ON_THE_ISSUE]);
    recorded.mockResolvedValueOnce(false);

    await postOrResume(ports, TO_POST);

    expect(comment).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledWith(EVENT);
  });

  it("refuses a different verdict from the same session on the same digest, naming the one on the issue, with nothing written", async () => {
    vi.mocked(parseVerdict).mockReturnValue({
      writer: WRITER,
      verdict: { ...VERDICT, counterArgument: "An earlier argument." },
    });
    const { ports, comment, record } = portsFor([ON_THE_ISSUE]);

    await expect(postOrResume(ports, TO_POST)).rejects.toThrow(
      new DecisionError(
        `Session challenge-2252 already posted a verdict on brief #2241 for this brief's digest, at ${ON_ISSUE}, with different text. Post the same verdict to resume; a changed brief has a new digest, so its verdict posts as usual.`,
      ),
    );
    expect(comment).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("posts the verdict as usual when the verdict on the issue is for another digest", async () => {
    vi.mocked(parseVerdict).mockReturnValue({
      writer: WRITER,
      verdict: { ...VERDICT, digest: "b".repeat(64) },
    });
    const { ports, comment } = portsFor([ON_THE_ISSUE]);

    await postOrResume(ports, TO_POST);

    expect(comment).toHaveBeenCalledTimes(1);
  });
});

describe("postOrResume: a refused record names the command that resumes it", () => {
  it("says the verdict was posted at its URL, and names the rerun that records only the missing event", async () => {
    const { ports, record } = portsFor();
    record.mockResolvedValueOnce({ ok: false, message: "the ledger is full." });

    await expect(postOrResume(ports, TO_POST)).rejects.toThrow(
      new DecisionError(
        `The verdict was posted at ${URL}, but its event was not recorded: the ledger is full. Rerun \`harness decision post verdict --issue 2241\` with the same verdict on stdin: it posts nothing and records only the missing event.`,
      ),
    );
  });
});
