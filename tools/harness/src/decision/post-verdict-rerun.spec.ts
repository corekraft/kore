import { beforeEach, describe, expect, it, vi } from "vitest";
import { carriesApproval, senderFrom, type Sender } from "../sender/index.js";
import { DecisionError } from "./decision.js";
import {
  parseWriterMarker,
  renderVerdict,
  briefDigest,
  type DoorTests,
  type Writer,
} from "./markers.js";
import { postVerdict } from "./post.js";
import type { IssueComment, VerdictPorts } from "./verdict-ports.js";
import { parseVerdictInput, type VerdictInput } from "./verdict-input.js";

// postVerdict is the unit: the sender reader, the approval check, the verdict parser, the brief's
// writer marker, the digest and the verdict renderer are mocked, so each test asserts what postVerdict
// does with their results (ADR 0098). Every refusal must leave the comment and the record unwritten.

vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  carriesApproval: vi.fn(),
  senderFrom: vi.fn(),
}));
vi.mock("./verdict-input.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./verdict-input.js")>()),
  parseVerdictInput: vi.fn(),
}));
vi.mock("./markers.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markers.js")>()),
  briefDigest: vi.fn(),
  parseWriterMarker: vi.fn(),
  renderVerdict: vi.fn(),
}));

const ENV = {
  KORE_ROLE: "challenger",
  KORE_AGENT: "challenge-2252",
  KORE_MODEL: "claude-haiku-5-5",
};
const STDIN = "the verdict text read from stdin";
const BRIEF_BODY = "the brief issue body as GitHub holds it";
const DIGEST = "a".repeat(64);
const COMMENT_URL =
  "https://github.com/corekraft/kore/issues/2241#issuecomment-1";
const RENDERED = "RENDERED VERDICT BODY";
const SENDER: Sender = {
  command: "decision post verdict",
  session: { role: "challenger", name: "challenge-2252" },
};
const AUTHOR: Writer = {
  role: "researcher",
  session: "decide-2241",
  model: "claude-sonnet-5-5",
};
const INPUT: VerdictInput = {
  door: "two-way",
  tests: {
    flagOrNoChange: true,
    revertable: true,
    noExternalEffect: true,
    destroysNothing: true,
  },
  counterArgument: "The flag still ships the dead path.",
  escalates: false,
};
const OPTIONS = { issue: 2241, outsideProduct: false, twoWayCheck: true };
const PRIOR_URL =
  "https://github.com/corekraft/kore/issues/2241#issuecomment-2";
const TESTS: DoorTests = {
  flagOrNoChange: true,
  revertable: true,
  noExternalEffect: true,
  destroysNothing: true,
};

function portsFor(env: Readonly<Record<string, string | undefined>> = ENV) {
  const brief = vi.fn<VerdictPorts["brief"]>(() => Promise.resolve(BRIEF_BODY));
  const comment = vi.fn<VerdictPorts["comment"]>(() =>
    Promise.resolve(COMMENT_URL),
  );
  const comments = vi.fn<VerdictPorts["comments"]>(() => Promise.resolve([]));
  const recorded = vi.fn<VerdictPorts["recorded"]>(() =>
    Promise.resolve(false),
  );
  const record = vi.fn<VerdictPorts["record"]>(() =>
    Promise.resolve({ ok: true as const }),
  );
  const ports: VerdictPorts = {
    env,
    brief,
    comment,
    comments,
    recorded,
    record,
  };
  return { ports, brief, comment, comments, recorded, record };
}

/**
 * A verdict comment on the brief issue, rendered by the real renderer, as an earlier post of the same
 * challenger left it: its sender line, writer marker, payload and text.
 */
async function commentOnIssue(
  counterArgument = INPUT.counterArgument,
  digest = DIGEST,
): Promise<IssueComment> {
  const real =
    await vi.importActual<typeof import("./markers.js")>("./markers.js");
  const body = real.renderVerdict(
    SENDER,
    {
      role: "challenger",
      session: "challenge-2252",
      model: "claude-haiku-5-5",
    },
    {
      brief: 2241,
      door: "two-way",
      tests: TESTS,
      counterArgument,
      escalates: false,
      outsideProduct: false,
      digest,
    },
  );
  return { body, url: PRIOR_URL };
}

beforeEach(() => {
  vi.mocked(parseVerdictInput).mockReturnValue({ input: INPUT });
  vi.mocked(carriesApproval).mockReturnValue(false);
  vi.mocked(senderFrom).mockReturnValue(SENDER);
  vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);
  vi.mocked(briefDigest).mockReturnValue(DIGEST);
  vi.mocked(renderVerdict).mockReturnValue(RENDERED);
});

describe("postVerdict: a rerun of the same verdict posts nothing", () => {
  it("writes nothing and returns the verdict on the issue when the same verdict is on it and in the ledger", async () => {
    const { ports, comment, record, comments, recorded } = portsFor();
    comments.mockResolvedValueOnce([await commentOnIssue()]);
    recorded.mockResolvedValueOnce(true);

    const posted = await postVerdict(ports, STDIN, OPTIONS);

    expect(recorded).toHaveBeenCalledWith(
      "decision.verdict",
      2241,
      "challenge-2252",
      DIGEST,
    );
    expect(comment).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
    expect(posted).toMatchObject({
      url: PRIOR_URL,
      reused: true,
      door: "two-way",
      session: "challenge-2252",
      digest: DIGEST,
    });
  });

  it("records decision.verdict from the verdict on the issue, and posts nothing, when its event is missing", async () => {
    const { ports, comment, record, comments } = portsFor();
    comments.mockResolvedValueOnce([await commentOnIssue()]);

    await postVerdict(ports, STDIN, OPTIONS);

    expect(comment).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledWith({
      number: 2241,
      door: "two-way",
      escalates: false,
      outsideProduct: false,
      role: "challenger",
      session: "challenge-2252",
      writerModel: "claude-haiku-5-5",
      digest: DIGEST,
    });
  });

  it("posts the verdict as usual when the verdict on the issue is for another brief digest", async () => {
    const { ports, comment, comments } = portsFor();
    comments.mockResolvedValueOnce([
      await commentOnIssue(undefined, "c".repeat(64)),
    ]);

    const posted = await postVerdict(ports, STDIN, OPTIONS);

    expect(comment).toHaveBeenCalledTimes(1);
    expect(posted.reused).toBe(false);
  });

  it("ignores a comment that is not a verdict, and posts as usual", async () => {
    const { ports, comment, comments } = portsFor();
    comments.mockResolvedValueOnce([
      { body: "a plain comment with no verdict", url: PRIOR_URL },
    ]);

    await postVerdict(ports, STDIN, OPTIONS);

    expect(comment).toHaveBeenCalledTimes(1);
  });

  it("refuses a different verdict from the same session on the same digest, naming the one on the issue, with nothing written", async () => {
    const { ports, comment, record, comments } = portsFor();
    comments.mockResolvedValueOnce([
      await commentOnIssue("An earlier counter-argument."),
    ]);

    await expect(postVerdict(ports, STDIN, OPTIONS)).rejects.toThrow(
      new DecisionError(
        `Session challenge-2252 already posted a verdict on brief #2241 for this brief's digest, at ${PRIOR_URL}, with different text. Post the same verdict to resume; a changed brief has a new digest, so its verdict posts as usual.`,
      ),
    );

    expect(comment).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });
});

describe("postVerdict: the record that failed after the comment", () => {
  it("names the rerun command, and that it posts nothing, when the record is rejected", async () => {
    const { ports, record } = portsFor();
    record.mockResolvedValueOnce({ ok: false, message: "the ledger is full." });

    await expect(postVerdict(ports, STDIN, OPTIONS)).rejects.toThrow(
      new DecisionError(
        `The verdict was posted at ${COMMENT_URL}, but its event was not recorded: the ledger is full. Rerun \`harness decision post verdict --issue 2241\` with the same verdict on stdin: it posts nothing and records only the missing event.`,
      ),
    );
  });
});
