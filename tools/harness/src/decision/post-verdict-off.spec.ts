import { beforeEach, describe, expect, it, vi } from "vitest";
import { carriesApproval, senderFrom, type Sender } from "../sender/index.js";
import { DecisionError } from "./decision.js";
import { parseWriterMarker, briefDigest, type Writer } from "./markers.js";
import { postVerdict } from "./post.js";
import { postOnce } from "./verdict-once.js";
import type { PostedVerdict, VerdictPorts } from "./verdict-ports.js";
import { postOrResume } from "./verdict-rerun.js";
import { parseVerdictInput, type VerdictInput } from "./verdict-input.js";

// postVerdict with decision-two-way-check off (#2254) is main's post: it hands the verdict to postOnce, with an
// event that names no digest, and never to postOrResume, so nothing reads the issue's comments or resumes. Both
// posts are mocked, with the sender reader, the approval check, the verdict parser, the writer marker and the
// digest, so each test asserts what postVerdict hands them (ADR 0098). postOnce's own post is in verdict-once.spec.ts.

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
}));
vi.mock("./verdict-once.js", () => ({ postOnce: vi.fn() }));
vi.mock("./verdict-rerun.js", () => ({ postOrResume: vi.fn() }));

const ENV = {
  KORE_ROLE: "challenger",
  KORE_AGENT: "challenge-2252",
  KORE_MODEL: "claude-haiku-5-5",
};
const STDIN = "the verdict text read from stdin";
const BRIEF_BODY = "the brief issue body as GitHub holds it";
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
const POSTED: PostedVerdict = {
  number: 2241,
  url: "https://github.com/corekraft/kore/issues/2241#issuecomment-1",
  door: "two-way",
  escalates: false,
  outsideProduct: false,
  reused: false,
  session: "challenge-2252",
  digest: DIGEST,
};

function portsFor(): VerdictPorts {
  return {
    env: ENV,
    brief: vi.fn<VerdictPorts["brief"]>(() => Promise.resolve(BRIEF_BODY)),
    comment: vi.fn<VerdictPorts["comment"]>(),
    comments: vi.fn<VerdictPorts["comments"]>(),
    recorded: vi.fn<VerdictPorts["recorded"]>(),
    record: vi.fn<VerdictPorts["record"]>(),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseVerdictInput).mockReturnValue({ input: INPUT });
  vi.mocked(carriesApproval).mockReturnValue(false);
  vi.mocked(senderFrom).mockReturnValue(SENDER);
  vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);
  vi.mocked(briefDigest).mockReturnValue(DIGEST);
  vi.mocked(postOnce).mockResolvedValue(POSTED);
});

describe("postVerdict with decision-two-way-check off: the post is main's", () => {
  it("hands postOnce the ports, sender, writer, the verdict on the brief's digest, and main's event with no digest", async () => {
    const ports = portsFor();

    await postVerdict(ports, STDIN, OFF);

    expect(postOnce).toHaveBeenCalledTimes(1);
    expect(postOnce).toHaveBeenCalledWith(ports, {
      sender: SENDER,
      writer: WRITER,
      verdict: {
        brief: 2241,
        door: "two-way",
        tests: INPUT.tests,
        counterArgument: "The flag still ships the dead path.",
        escalates: false,
        outsideProduct: false,
        digest: DIGEST,
      },
      event: {
        number: 2241,
        door: "two-way",
        escalates: false,
        outsideProduct: false,
        role: "challenger",
        session: "challenge-2252",
        writerModel: "claude-haiku-5-5",
      },
    });
  });

  it("does not call postOrResume, so nothing reads the issue's comments or resumes", async () => {
    await postVerdict(portsFor(), STDIN, OFF);

    expect(postOrResume).not.toHaveBeenCalled();
  });

  it("returns what postOnce returns", async () => {
    expect(await postVerdict(portsFor(), STDIN, OFF)).toBe(POSTED);
  });

  it("names --outside-product on both the verdict and main's event", async () => {
    const ports = portsFor();

    await postVerdict(ports, STDIN, { ...OFF, outsideProduct: true });

    expect(postOnce).toHaveBeenCalledWith(
      ports,
      expect.objectContaining({
        verdict: expect.objectContaining({ outsideProduct: true }),
        event: expect.objectContaining({ outsideProduct: true }),
      }),
    );
  });

  it("lets a refusal from postOnce through unchanged", async () => {
    const refusal = new DecisionError("the ledger is full.");
    vi.mocked(postOnce).mockRejectedValue(refusal);

    await expect(postVerdict(portsFor(), STDIN, OFF)).rejects.toBe(refusal);
  });
});

describe("postVerdict with decision-two-way-check off: a refusal posts nothing", () => {
  it("refuses a verdict whose model equals the brief's before either post is called", async () => {
    vi.mocked(parseWriterMarker).mockReturnValue({
      ...AUTHOR,
      model: "claude-haiku-5-5",
    });

    await expect(postVerdict(portsFor(), STDIN, OFF)).rejects.toThrow(
      /model equals the brief's model \(claude-haiku-5-5\)/,
    );

    expect(postOnce).not.toHaveBeenCalled();
    expect(postOrResume).not.toHaveBeenCalled();
  });
});
