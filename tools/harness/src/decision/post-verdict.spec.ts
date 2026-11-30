import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  APPROVAL_REFUSAL,
  carriesApproval,
  senderFrom,
  type Sender,
} from "../sender/index.js";
import { DecisionError } from "./decision.js";
import { parseWriterMarker, briefDigest, type Writer } from "./markers.js";
import { postVerdict } from "./post.js";
import { postOnce } from "./verdict-once.js";
import type { PostedVerdict, VerdictPorts } from "./verdict-ports.js";
import { postOrResume } from "./verdict-rerun.js";
import { parseVerdictInput, type VerdictInput } from "./verdict-input.js";

// postVerdict is the unit: the sender reader, the approval check, the verdict parser, the brief's writer
// marker, the digest, and both posts (postOnce with decision-two-way-check off, postOrResume with it on) are
// mocked, so each test asserts what postVerdict hands them (ADR 0098). With the flag on it hands the verdict to
// postOrResume alone; every refusal calls neither post. The flag-off post is in post-verdict-off.spec.ts.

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
const ON = { issue: 2241, outsideProduct: false, twoWayCheck: true };
const RESUMED: PostedVerdict = {
  number: 2241,
  url: "https://github.com/corekraft/kore/issues/2241#issuecomment-2",
  door: "two-way",
  escalates: false,
  outsideProduct: false,
  reused: true,
  session: "challenge-2252",
  digest: DIGEST,
};

function portsFor(env: Readonly<Record<string, string | undefined>> = ENV) {
  const brief = vi.fn<VerdictPorts["brief"]>(() => Promise.resolve(BRIEF_BODY));
  const ports: VerdictPorts = {
    env,
    brief,
    comment: vi.fn<VerdictPorts["comment"]>(),
    comments: vi.fn<VerdictPorts["comments"]>(),
    recorded: vi.fn<VerdictPorts["recorded"]>(),
    record: vi.fn<VerdictPorts["record"]>(),
  };
  return { ports, brief };
}

/** Neither post was called, so nothing was posted or recorded. */
function nothingPosted(): void {
  expect(postOnce).not.toHaveBeenCalled();
  expect(postOrResume).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseVerdictInput).mockReturnValue({ input: INPUT });
  vi.mocked(carriesApproval).mockReturnValue(false);
  vi.mocked(senderFrom).mockReturnValue(SENDER);
  vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);
  vi.mocked(briefDigest).mockReturnValue(DIGEST);
  vi.mocked(postOrResume).mockResolvedValue(RESUMED);
});

describe("postVerdict with decision-two-way-check on: the post is resumable", () => {
  it("hands postOrResume the ports, sender, writer, the verdict on the brief's digest and the event with that digest", async () => {
    const { ports } = portsFor();

    await postVerdict(ports, STDIN, ON);

    expect(briefDigest).toHaveBeenCalledWith(BRIEF_BODY);
    expect(postOrResume).toHaveBeenCalledTimes(1);
    expect(postOrResume).toHaveBeenCalledWith(ports, {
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
        digest: DIGEST,
      },
    });
  });

  it("does not call main's post", async () => {
    const { ports } = portsFor();

    await postVerdict(ports, STDIN, ON);

    expect(postOnce).not.toHaveBeenCalled();
  });

  it("returns what postOrResume returns, so a rerun that posted nothing is reported as reused", async () => {
    const { ports } = portsFor();

    expect(await postVerdict(ports, STDIN, ON)).toBe(RESUMED);
  });

  it("names --outside-product on both the verdict and its event", async () => {
    const { ports } = portsFor();

    await postVerdict(ports, STDIN, { ...ON, outsideProduct: true });

    expect(postOrResume).toHaveBeenCalledWith(
      ports,
      expect.objectContaining({
        verdict: expect.objectContaining({ outsideProduct: true }),
        event: expect.objectContaining({ outsideProduct: true }),
      }),
    );
  });
});

describe("postVerdict with decision-two-way-check on: a one-way verdict and a refused post", () => {
  it("hands on a one-way verdict with no tests, and its escalation", async () => {
    vi.mocked(parseVerdictInput).mockReturnValue({
      input: {
        door: "one-way",
        counterArgument: "A sign-up cannot sit behind a flag.",
        escalates: true,
      },
    });
    const { ports } = portsFor();

    await postVerdict(ports, STDIN, ON);

    expect(postOrResume).toHaveBeenCalledWith(ports, {
      sender: SENDER,
      writer: WRITER,
      verdict: {
        brief: 2241,
        door: "one-way",
        counterArgument: "A sign-up cannot sit behind a flag.",
        escalates: true,
        outsideProduct: false,
        digest: DIGEST,
      },
      event: expect.objectContaining({ door: "one-way", escalates: true }),
    });
  });

  it("lets a refusal from postOrResume through unchanged", async () => {
    const refusal = new DecisionError("the verdict on the issue differs.");
    vi.mocked(postOrResume).mockRejectedValue(refusal);
    const { ports } = portsFor();

    await expect(postVerdict(ports, STDIN, ON)).rejects.toBe(refusal);
  });
});

describe("postVerdict: a refusal of the verdict, the model or the author posts nothing", () => {
  it("refuses an unreadable verdict before it reads the brief", async () => {
    vi.mocked(parseVerdictInput).mockReturnValue({
      error: 'the "### Route" section is missing',
    });
    const { ports, brief } = portsFor();

    await expect(postVerdict(ports, STDIN, ON)).rejects.toThrow(
      /"### Route" section is missing/,
    );

    expect(brief).not.toHaveBeenCalled();
    nothingPosted();
  });

  it("refuses a verdict whose model equals the brief's model, naming it", async () => {
    vi.mocked(parseWriterMarker).mockReturnValue({
      ...AUTHOR,
      model: "claude-haiku-5-5",
    });
    const { ports } = portsFor();

    await expect(postVerdict(ports, STDIN, ON)).rejects.toThrow(
      /model equals the brief's model \(claude-haiku-5-5\)/,
    );

    nothingPosted();
  });

  it("refuses a verdict from the brief author's session", async () => {
    vi.mocked(senderFrom).mockReturnValue({
      command: "decision post verdict",
      session: { role: "challenger", name: "decide-2241" },
    });
    vi.mocked(parseWriterMarker).mockReturnValue({
      ...AUTHOR,
      model: "claude-haiku-5-5-other",
    });
    const { ports } = portsFor({ ...ENV, KORE_AGENT: "decide-2241" });

    await expect(postVerdict(ports, STDIN, ON)).rejects.toThrow(
      /wrote the brief \(session decide-2241\)/,
    );

    nothingPosted();
  });

  it("refuses a brief with no writer marker, since no model can be checked", async () => {
    vi.mocked(parseWriterMarker).mockReturnValue(undefined);
    const { ports } = portsFor();

    await expect(postVerdict(ports, STDIN, ON)).rejects.toThrow(
      /Brief #2241 carries no writer marker[\s\S]*decision post brief/,
    );

    nothingPosted();
  });
});

describe("postVerdict: a refusal of the sender, the body or the model posts nothing", () => {
  it("refuses a sender that is not a challenger", async () => {
    vi.mocked(senderFrom).mockReturnValue({
      command: "decision post verdict",
      session: { role: "researcher", name: "decide-2252" },
    });
    const { ports } = portsFor({ ...ENV, KORE_ROLE: "researcher" });

    await expect(postVerdict(ports, STDIN, ON)).rejects.toThrow(
      /Only a challenger session posts a verdict, and this session's role is researcher/,
    );

    nothingPosted();
  });

  it("refuses a body that carries guardrail approval syntax, with the reader's refusal", async () => {
    vi.mocked(carriesApproval).mockReturnValue(true);
    const { ports } = portsFor();

    await expect(postVerdict(ports, STDIN, ON)).rejects.toThrow(
      new DecisionError(APPROVAL_REFUSAL),
    );

    nothingPosted();
  });

  it("refuses a model the environment does not set", async () => {
    const { ports } = portsFor({ ...ENV, KORE_MODEL: undefined });

    await expect(postVerdict(ports, STDIN, ON)).rejects.toThrow(
      /KORE_MODEL is not set/,
    );

    nothingPosted();
  });
});
