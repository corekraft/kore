import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  APPROVAL_REFUSAL,
  carriesApproval,
  senderFrom,
  type Sender,
} from "../sender/index.js";
import { DecisionError } from "./decision.js";
import {
  parseWriterMarker,
  renderVerdict,
  briefDigest,
  type Writer,
} from "./markers.js";
import { postVerdict, type VerdictPorts } from "./post.js";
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
const OPTIONS = { issue: 2241, outsideProduct: false };

function portsFor(env: Readonly<Record<string, string | undefined>> = ENV) {
  const brief = vi.fn<VerdictPorts["brief"]>(() => Promise.resolve(BRIEF_BODY));
  const comment = vi.fn<VerdictPorts["comment"]>(() =>
    Promise.resolve(COMMENT_URL),
  );
  const record = vi.fn<VerdictPorts["record"]>(() =>
    Promise.resolve({ ok: true as const }),
  );
  const ports: VerdictPorts = { env, brief, comment, record };
  return { ports, brief, comment, record };
}

beforeEach(() => {
  vi.mocked(parseVerdictInput).mockReturnValue({ input: INPUT });
  vi.mocked(carriesApproval).mockReturnValue(false);
  vi.mocked(senderFrom).mockReturnValue(SENDER);
  vi.mocked(parseWriterMarker).mockReturnValue(AUTHOR);
  vi.mocked(briefDigest).mockReturnValue(DIGEST);
  vi.mocked(renderVerdict).mockReturnValue(RENDERED);
});

describe("postVerdict: a valid verdict is posted and recorded", () => {
  it("posts the rendered verdict as a comment on the brief issue, and returns its URL", async () => {
    const { ports, comment } = portsFor();

    const posted = await postVerdict(ports, STDIN, OPTIONS);

    expect(comment).toHaveBeenCalledWith(2241, RENDERED);
    expect(posted).toEqual({
      number: 2241,
      url: COMMENT_URL,
      door: "two-way",
      escalates: false,
      outsideProduct: false,
    });
  });

  it("renders the verdict with the brief's digest, the counter-argument and the four tests", async () => {
    const { ports } = portsFor();

    await postVerdict(ports, STDIN, OPTIONS);

    expect(briefDigest).toHaveBeenCalledWith(BRIEF_BODY);
    expect(renderVerdict).toHaveBeenCalledWith(
      SENDER,
      {
        role: "challenger",
        session: "challenge-2252",
        model: "claude-haiku-5-5",
      },
      {
        brief: 2241,
        door: "two-way",
        tests: INPUT.tests,
        counterArgument: "The flag still ships the dead path.",
        escalates: false,
        outsideProduct: false,
        digest: DIGEST,
      },
    );
  });

  it("records decision.verdict with the door, escalation, outside-product flag and the challenger's writer", async () => {
    const { ports, record } = portsFor();

    await postVerdict(ports, STDIN, { issue: 2241, outsideProduct: true });

    expect(record).toHaveBeenCalledWith({
      number: 2241,
      door: "two-way",
      escalates: false,
      outsideProduct: true,
      role: "challenger",
      session: "challenge-2252",
      writerModel: "claude-haiku-5-5",
    });
  });

  it("records --outside-product on the verdict when it is given, and false when it is not", async () => {
    const { ports } = portsFor();

    await postVerdict(ports, STDIN, { issue: 2241, outsideProduct: true });

    expect(renderVerdict).toHaveBeenCalledWith(
      SENDER,
      expect.any(Object),
      expect.objectContaining({ outsideProduct: true }),
    );
  });
});

describe("postVerdict: a one-way verdict", () => {
  it("posts a one-way verdict with no tests", async () => {
    vi.mocked(parseVerdictInput).mockReturnValue({
      input: {
        door: "one-way",
        counterArgument: "A sign-up cannot sit behind a flag.",
        escalates: true,
      },
    });
    const { ports, comment } = portsFor();

    const posted = await postVerdict(ports, STDIN, OPTIONS);

    expect(renderVerdict).toHaveBeenCalledWith(
      SENDER,
      expect.any(Object),
      expect.not.objectContaining({ tests: expect.anything() }),
    );
    expect(posted).toMatchObject({ door: "one-way", escalates: true });
    expect(comment).toHaveBeenCalledTimes(1);
  });
});

describe("postVerdict: a refusal writes nothing", () => {
  it("refuses an unreadable verdict before it reads the brief, with no comment and no record", async () => {
    vi.mocked(parseVerdictInput).mockReturnValue({
      error: 'the "### Route" section is missing',
    });
    const { ports, brief, comment, record } = portsFor();

    await expect(postVerdict(ports, STDIN, OPTIONS)).rejects.toThrow(
      /"### Route" section is missing/,
    );

    expect(brief).not.toHaveBeenCalled();
    expect(comment).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });
});

describe("postVerdict: a refusal of the model, the author or the marker writes nothing", () => {
  it("refuses a verdict whose model equals the brief's model, naming it, with no write", async () => {
    vi.mocked(parseWriterMarker).mockReturnValue({
      ...AUTHOR,
      model: "claude-haiku-5-5",
    });
    const { ports, comment, record } = portsFor();

    await expect(postVerdict(ports, STDIN, OPTIONS)).rejects.toThrow(
      /model equals the brief's model \(claude-haiku-5-5\)/,
    );

    expect(comment).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("refuses a verdict from the brief author's session, with no write", async () => {
    vi.mocked(senderFrom).mockReturnValue({
      command: "decision post verdict",
      session: { role: "challenger", name: "decide-2241" },
    });
    vi.mocked(parseWriterMarker).mockReturnValue({
      ...AUTHOR,
      model: "claude-haiku-5-5-other",
    });
    const { ports, comment, record } = portsFor({
      ...ENV,
      KORE_AGENT: "decide-2241",
    });

    await expect(postVerdict(ports, STDIN, OPTIONS)).rejects.toThrow(
      /wrote the brief \(session decide-2241\)/,
    );

    expect(comment).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("refuses a brief with no writer marker, since no model can be checked, with no write", async () => {
    vi.mocked(parseWriterMarker).mockReturnValue(undefined);
    const { ports, comment, record } = portsFor();

    await expect(postVerdict(ports, STDIN, OPTIONS)).rejects.toThrow(
      /Brief #2241 carries no writer marker[\s\S]*decision post brief/,
    );

    expect(comment).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("refuses a sender that is not a challenger, with no write", async () => {
    vi.mocked(senderFrom).mockReturnValue({
      command: "decision post verdict",
      session: { role: "researcher", name: "decide-2252" },
    });
    const { ports, comment } = portsFor({ ...ENV, KORE_ROLE: "researcher" });

    await expect(postVerdict(ports, STDIN, OPTIONS)).rejects.toThrow(
      /Only a challenger session posts a verdict, and this session's role is researcher/,
    );

    expect(comment).not.toHaveBeenCalled();
  });

  it("refuses a body that carries guardrail approval syntax, with the reader's refusal", async () => {
    vi.mocked(carriesApproval).mockReturnValue(true);
    const { ports, comment } = portsFor();

    await expect(postVerdict(ports, STDIN, OPTIONS)).rejects.toThrow(
      new DecisionError(APPROVAL_REFUSAL),
    );

    expect(comment).not.toHaveBeenCalled();
  });

  it("refuses a model the environment does not set, with no write", async () => {
    const { ports, comment } = portsFor({ ...ENV, KORE_MODEL: undefined });

    await expect(postVerdict(ports, STDIN, OPTIONS)).rejects.toThrow(
      /KORE_MODEL is not set/,
    );

    expect(comment).not.toHaveBeenCalled();
  });
});

describe("postVerdict: the record that failed after the comment", () => {
  it("says the verdict was posted at its URL and not to post it again, when the record is rejected", async () => {
    const { ports, record } = portsFor();
    record.mockResolvedValueOnce({ ok: false, message: "the ledger is full." });

    await expect(postVerdict(ports, STDIN, OPTIONS)).rejects.toThrow(
      new DecisionError(
        `The verdict was posted at ${COMMENT_URL}, but its event was not recorded: the ledger is full. Do not post it again.`,
      ),
    );
  });
});
