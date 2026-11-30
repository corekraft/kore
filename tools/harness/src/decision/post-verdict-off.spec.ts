import { beforeEach, describe, expect, it, vi } from "vitest";
import { carriesApproval, senderFrom, type Sender } from "../sender/index.js";
import { DecisionError } from "./decision.js";
import {
  parseWriterMarker,
  renderVerdict,
  briefDigest,
  type Writer,
} from "./markers.js";
import { postVerdict } from "./post.js";
import type { VerdictPorts } from "./verdict-ports.js";
import { parseVerdictInput, type VerdictInput } from "./verdict-input.js";

// postVerdict with decision-two-way-check off (#2254) is main's post: one comment, then decision.verdict with
// no digest. It reads no comment on the issue, checks no record and resumes nothing. The mocks are those of
// post-verdict.spec.ts, so each test asserts what postVerdict does with their results.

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
const OFF = { issue: 2241, outsideProduct: false, twoWayCheck: false };

function portsFor() {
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
    env: ENV,
    brief,
    comment,
    comments,
    recorded,
    record,
  };
  return { ports, comment, comments, recorded, record };
}

beforeEach(() => {
  vi.mocked(parseVerdictInput).mockReturnValue({ input: INPUT });
  vi.mocked(carriesApproval).mockReturnValue(false);
  vi.mocked(senderFrom).mockReturnValue(SENDER);
  vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);
  vi.mocked(briefDigest).mockReturnValue(DIGEST);
  vi.mocked(renderVerdict).mockReturnValue(RENDERED);
});

describe("postVerdict with the two-way check off: the post is main's", () => {
  it("posts the rendered verdict once as a comment, and reports it as posted now", async () => {
    const { ports, comment } = portsFor();

    const posted = await postVerdict(ports, STDIN, OFF);

    expect(comment).toHaveBeenCalledTimes(1);
    expect(comment).toHaveBeenCalledWith(2241, RENDERED);
    expect(posted).toStrictEqual({
      number: 2241,
      url: COMMENT_URL,
      door: "two-way",
      escalates: false,
      outsideProduct: false,
      reused: false,
      session: "challenge-2252",
      digest: DIGEST,
    });
  });

  it("renders the verdict with the brief's digest, so the comment body is the one main posts", async () => {
    const { ports } = portsFor();

    await postVerdict(ports, STDIN, OFF);

    expect(renderVerdict).toHaveBeenCalledWith(
      SENDER,
      {
        role: "challenger",
        session: "challenge-2252",
        model: "claude-haiku-5-5",
      },
      expect.objectContaining({ digest: DIGEST }),
    );
  });

  it("records decision.verdict once with main's fields and no digest", async () => {
    const { ports, record } = portsFor();

    await postVerdict(ports, STDIN, { ...OFF, outsideProduct: true });

    expect(record).toHaveBeenCalledTimes(1);
    expect(record.mock.calls[0]?.[0]).toStrictEqual({
      number: 2241,
      door: "two-way",
      escalates: false,
      outsideProduct: true,
      role: "challenger",
      session: "challenge-2252",
      writerModel: "claude-haiku-5-5",
    });
  });

  it("reads no comment on the issue and checks no record, so it makes no extra gh read and no resume", async () => {
    const { ports, comments, recorded } = portsFor();

    await postVerdict(ports, STDIN, OFF);

    expect(comments).not.toHaveBeenCalled();
    expect(recorded).not.toHaveBeenCalled();
  });

  it("posts again when the same verdict is already on the issue, since nothing is resumed", async () => {
    const { ports, comment, comments } = portsFor();
    vi.mocked(comments).mockResolvedValue([
      { body: "an earlier verdict", url: COMMENT_URL },
    ]);

    await postVerdict(ports, STDIN, OFF);

    expect(comment).toHaveBeenCalledTimes(1);
    expect(comments).not.toHaveBeenCalled();
  });
});

describe("postVerdict with the two-way check off: a refusal", () => {
  it("refuses a record that fails with main's message, which says not to post it again", async () => {
    const { ports, record } = portsFor();
    vi.mocked(record).mockResolvedValueOnce({
      ok: false,
      message: "the ledger is full.",
    });

    await expect(postVerdict(ports, STDIN, OFF)).rejects.toThrow(
      new DecisionError(
        `The verdict was posted at ${COMMENT_URL}, but its event was not recorded: the ledger is full. Do not post it again.`,
      ),
    );
  });

  it("refuses a verdict whose model equals the brief's before anything is read or posted", async () => {
    vi.mocked(parseWriterMarker).mockReturnValue({
      ...AUTHOR,
      model: "claude-haiku-5-5",
    });
    const { ports, comment, comments, record } = portsFor();

    await expect(postVerdict(ports, STDIN, OFF)).rejects.toThrow(
      /model equals the brief's model \(claude-haiku-5-5\)/,
    );

    expect(comment).not.toHaveBeenCalled();
    expect(comments).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });
});
