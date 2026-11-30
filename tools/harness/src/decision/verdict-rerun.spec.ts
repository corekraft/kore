import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Sender } from "../sender/index.js";
import { DecisionError } from "./decision.js";
import {
  parseVerdict,
  renderVerdict,
  type Verdict,
  type Writer,
} from "./markers.js";
import {
  postedVerdictOf,
  resumeCommand,
  type IssueComment,
  type PostedVerdict,
  type VerdictPorts,
  type VerdictRecord,
} from "./verdict-ports.js";
import { postOrResume, type VerdictToPost } from "./verdict-rerun.js";

// postOrResume is the unit: the markers' verdict reader and renderer, the posted verdict's builder and the resume
// command are mocked, and the ports are fakes, so each test asserts what it posts and records for a verdict that is
// new, already on record, or already on the issue (ADR 0098).

vi.mock("./markers.js", () => ({
  parseVerdict: vi.fn(),
  renderVerdict: vi.fn(),
}));
vi.mock("./verdict-ports.js", () => ({
  postedVerdictOf: vi.fn(),
  resumeCommand: vi.fn(),
}));

const URL = "https://github.com/corekraft/kore/issues/2241#issuecomment-5";
const ON_ISSUE = "https://github.com/corekraft/kore/issues/2241#issuecomment-4";
const DIGEST = "a".repeat(64);
const RESUME = "RESUME COMMAND";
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
const POSTED: PostedVerdict = {
  number: 2241,
  url: URL,
  door: "one-way",
  escalates: false,
  outsideProduct: false,
  reused: false,
  session: "challenge-2252",
  digest: DIGEST,
};
const ON_THE_ISSUE: IssueComment = { body: "a verdict", url: ON_ISSUE };

function portsFor(comments: readonly IssueComment[] = []) {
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
    brief: vi.fn<VerdictPorts["brief"]>(),
    comments: commentsPort,
    comment,
    recorded,
    record,
  };
  return { ports, comments: commentsPort, comment, recorded, record };
}

/** The verdict parser reads ON_THE_ISSUE as this verdict, under this writer. */
function onIssueReadsAs(verdict: Verdict, writer: Writer = WRITER): void {
  vi.mocked(parseVerdict).mockReturnValue({ writer, verdict });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(renderVerdict).mockReturnValue("RENDERED VERDICT");
  vi.mocked(parseVerdict).mockReturnValue(undefined);
  vi.mocked(postedVerdictOf).mockReturnValue(POSTED);
  vi.mocked(resumeCommand).mockReturnValue(RESUME);
});

describe("postOrResume: a verdict not yet on the issue", () => {
  it("reads the comments on the brief's issue, posts the rendered verdict and records decision.verdict", async () => {
    const { ports, comments, comment, record } = portsFor();

    await postOrResume(ports, TO_POST);

    expect(comments).toHaveBeenCalledWith(2241);
    expect(renderVerdict).toHaveBeenCalledWith(SENDER, WRITER, VERDICT);
    expect(comment).toHaveBeenCalledWith(2241, "RENDERED VERDICT");
    expect(record).toHaveBeenCalledWith(EVENT);
  });

  it("returns the verdict built from its event, digest and new URL as posted now", async () => {
    const { ports } = portsFor();

    expect(await postOrResume(ports, TO_POST)).toBe(POSTED);
    expect(postedVerdictOf).toHaveBeenCalledWith(EVENT, DIGEST, URL, false);
  });

  it("checks no ledger record, since nothing on the issue needs resuming", async () => {
    const { ports, recorded } = portsFor();

    await postOrResume(ports, TO_POST);

    expect(recorded).not.toHaveBeenCalled();
  });

  it("ignores a comment the verdict reader reads as no verdict, and posts as usual", async () => {
    const { ports, comment } = portsFor([
      { body: "a plain comment", url: ON_ISSUE },
    ]);

    await postOrResume(ports, TO_POST);

    expect(parseVerdict).toHaveBeenCalledWith("a plain comment");
    expect(comment).toHaveBeenCalledTimes(1);
  });
});

describe("postOrResume: a verdict on the issue that is not this one", () => {
  it("posts as usual when the verdict on the issue is for another digest", async () => {
    onIssueReadsAs({ ...VERDICT, digest: "b".repeat(64) });
    const { ports, comment } = portsFor([ON_THE_ISSUE]);

    await postOrResume(ports, TO_POST);

    expect(comment).toHaveBeenCalledTimes(1);
  });

  it("posts as usual when the verdict on the issue is another session's", async () => {
    onIssueReadsAs(VERDICT, { ...WRITER, session: "challenge-9999" });
    const { ports, comment } = portsFor([ON_THE_ISSUE]);

    await postOrResume(ports, TO_POST);

    expect(comment).toHaveBeenCalledTimes(1);
  });

  it("posts as usual when the verdict on the issue names another brief", async () => {
    onIssueReadsAs({ ...VERDICT, brief: 9999 });
    const { ports, comment } = portsFor([ON_THE_ISSUE]);

    await postOrResume(ports, TO_POST);

    expect(comment).toHaveBeenCalledTimes(1);
  });
});

describe("postOrResume: the same verdict already on the issue", () => {
  beforeEach(() => {
    onIssueReadsAs(VERDICT);
  });

  it("asks the ledger for decision.verdict under the issue, session and digest", async () => {
    const { ports, recorded } = portsFor([ON_THE_ISSUE]);

    await postOrResume(ports, TO_POST);

    expect(recorded).toHaveBeenCalledWith(
      "decision.verdict",
      2241,
      "challenge-2252",
      DIGEST,
    );
  });

  it("posts nothing and records nothing when decision.verdict is already in the ledger, and reports it as reused", async () => {
    const { ports, comment, record, recorded } = portsFor([ON_THE_ISSUE]);
    recorded.mockResolvedValueOnce(true);

    const posted = await postOrResume(ports, TO_POST);

    expect(comment).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
    expect(postedVerdictOf).toHaveBeenCalledWith(EVENT, DIGEST, ON_ISSUE, true);
    expect(posted).toBe(POSTED);
  });

  it("records decision.verdict when the ledger lacks it, posts nothing, and reports the URL on the issue as reused", async () => {
    const { ports, comment, record } = portsFor([ON_THE_ISSUE]);

    await postOrResume(ports, TO_POST);

    expect(comment).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledWith(EVENT);
    expect(postedVerdictOf).toHaveBeenCalledWith(EVENT, DIGEST, ON_ISSUE, true);
  });
});

describe("postOrResume: a refusal", () => {
  it("refuses a different verdict from the same session on the same digest, naming the one on the issue, with nothing written", async () => {
    onIssueReadsAs({ ...VERDICT, counterArgument: "An earlier argument." });
    const { ports, comment, record } = portsFor([ON_THE_ISSUE]);

    await expect(postOrResume(ports, TO_POST)).rejects.toThrow(
      new DecisionError(
        `Session challenge-2252 already posted a verdict on brief #2241 for this brief's digest, at ${ON_ISSUE}, with different text. Post the same verdict to resume; a changed brief has a new digest, so its verdict posts as usual.`,
      ),
    );
    expect(comment).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("says the verdict was posted at its URL, and names the rerun that records only the missing event", async () => {
    const { ports, record } = portsFor();
    record.mockResolvedValueOnce({ ok: false, message: "the ledger is full." });

    await expect(postOrResume(ports, TO_POST)).rejects.toThrow(
      new DecisionError(
        `The verdict was posted at ${URL}, but its event was not recorded: the ledger is full. Rerun ${RESUME} with the same verdict on stdin: it posts nothing and records only the missing event.`,
      ),
    );
    expect(resumeCommand).toHaveBeenCalledWith(2241);
  });
});
