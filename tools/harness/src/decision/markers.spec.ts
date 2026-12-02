import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatSender, readSender, type Sender } from "../sender/index.js";
import {
  briefDigest,
  briefTextOf,
  parseVerdict,
  parseWriterMarker,
  renderBrief,
  renderVerdict,
  type DoorTests,
  type Verdict,
  type Writer,
} from "./markers.js";

vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  formatSender: vi.fn(),
  readSender: vi.fn(),
}));

const writer: Writer = {
  role: "researcher",
  session: "decide-2241",
  model: "claude-haiku-5-5",
};

const sender: Sender = {
  command: "decision brief",
  session: { role: "researcher", name: "decide-2241" },
};

const brief = "Question: which store holds the backups?\n\nOptions: A or B.";

const allPass: DoorTests = {
  flagOrNoChange: true,
  revertable: true,
  noExternalEffect: true,
  destroysNothing: true,
};

const digest = briefDigest(brief);

/** The sender domain is stubbed: formatSender writes this fixed line, and each case sets what readSender reads back from it. */
const SENDER_LINE = "sender: researcher decide-2241 (decision brief)";

beforeEach(() => {
  vi.mocked(formatSender).mockReturnValue(SENDER_LINE);
  vi.mocked(readSender).mockReturnValue(sender);
});

const twoWay: Verdict = {
  brief: 2241,
  door: "two-way",
  tests: allPass,
  counterArgument:
    'A flag that is off still ships code: "dead" paths -> risk <here>.\n- second line',
  escalates: false,
  outsideProduct: true,
  digest,
};

const oneWay: Verdict = {
  brief: 2241,
  door: "one-way",
  counterArgument: "An external sign-up cannot sit behind a flag.",
  escalates: true,
  outsideProduct: false,
  digest,
};

const challenger: Writer = {
  role: "challenger",
  session: "challenge-2241",
  model: "claude-sonnet-5-5",
};

const challengerSender: Sender = {
  command: "decision verdict",
  session: { role: "challenger", name: "challenge-2241" },
};

describe("the writer marker on a brief", () => {
  it("names the role, session and model that wrote the brief, and parses them back", () => {
    const body = renderBrief(sender, writer, brief);
    expect(parseWriterMarker(body)).toStrictEqual(writer);
  });

  it("parses as no marker when the body has no sender line", () => {
    vi.mocked(readSender).mockReturnValue(undefined);
    expect(
      parseWriterMarker(renderBrief(sender, writer, brief)),
    ).toBeUndefined();
  });

  it("parses as no marker when the marker is missing", () => {
    expect(parseWriterMarker(`${SENDER_LINE}\n${brief}`)).toBeUndefined();
  });

  it("parses as no marker when a field of the marker is malformed", () => {
    const body = renderBrief(sender, writer, brief).replace(
      "model=claude-haiku-5-5",
      "model=claude haiku",
    );
    expect(parseWriterMarker(body)).toBeUndefined();
  });

  it("parses as no marker when the marker names another session than the sender line", () => {
    const body = renderBrief(
      sender,
      { ...writer, session: "someone-else" },
      brief,
    );
    expect(parseWriterMarker(body)).toBeUndefined();
  });

  it("parses as no marker when the sender is the main session, which names no role", () => {
    const mainSession: Sender = { command: "decision brief" };
    vi.mocked(readSender).mockReturnValue(mainSession);
    const body = renderBrief(mainSession, writer, brief);
    expect(parseWriterMarker(body)).toBeUndefined();
  });
});

describe("a verdict", () => {
  beforeEach(() => {
    vi.mocked(readSender).mockReturnValue(challengerSender);
  });

  it("round-trips a two-way verdict with its four tests, counter-argument and digest", () => {
    const body = renderVerdict(challengerSender, challenger, twoWay);
    expect(parseVerdict(body)).toStrictEqual({
      writer: challenger,
      verdict: twoWay,
    });
  });

  it("round-trips a one-way verdict, which carries no tests", () => {
    const body = renderVerdict(challengerSender, challenger, oneWay);
    expect(parseVerdict(body)).toStrictEqual({
      writer: challenger,
      verdict: oneWay,
    });
  });

  it("refuses a two-way verdict with any test unticked, so it cannot read as two-way", () => {
    const body = renderVerdict(challengerSender, challenger, {
      ...twoWay,
      tests: { ...allPass, revertable: false },
    });
    expect(parseVerdict(body)).toBeUndefined();
  });

  it("refuses a verdict with no counter-argument, since the strongest one is part of it", () => {
    const body = renderVerdict(challengerSender, challenger, {
      ...oneWay,
      counterArgument: "",
    });
    expect(parseVerdict(body)).toBeUndefined();
  });

  it("parses as no verdict when the sender line is missing", () => {
    vi.mocked(readSender).mockReturnValue(undefined);
    expect(
      parseVerdict(renderVerdict(challengerSender, challenger, twoWay)),
    ).toBeUndefined();
  });

  it("parses as no verdict when its door is not two-way or one-way", () => {
    const body = renderVerdict(challengerSender, challenger, oneWay).replace(
      '"door":"one-way"',
      '"door":"advisor"',
    );
    expect(body).toContain('"door":"advisor"');
    expect(parseVerdict(body)).toBeUndefined();
  });

  it("parses as no verdict when its digest is not a SHA-256 hex digest", () => {
    const body = renderVerdict(challengerSender, challenger, oneWay).replace(
      digest,
      "not-a-digest",
    );
    expect(parseVerdict(body)).toBeUndefined();
  });

  it("parses as no verdict when the writer marker is missing", () => {
    const body = renderVerdict(challengerSender, challenger, oneWay).replace(
      /^<!-- decision-writer .* -->\n/m,
      "",
    );
    expect(parseVerdict(body)).toBeUndefined();
  });
});

describe("the brief text a filed body carries", () => {
  it("is the brief's text, without the sender line and the writer marker, so another session's copy reads the same", () => {
    const first = `${SENDER_LINE}\n<!-- decision-writer role=researcher session=decide-2241 model=claude-haiku-5-5 -->\n${brief}`;
    const second = `sender: researcher decide-2777 (decision post brief)\n<!-- decision-writer role=researcher session=decide-2777 model=claude-sonnet-4-6 -->\n${brief}`;
    expect(briefTextOf(first)).toBe(brief);
    expect(briefTextOf(second)).toBe(brief);
  });

  it("reads a filed body the same whatever its line endings, as a body re-saved by GitHub", () => {
    const filed = `${SENDER_LINE}\n<!-- decision-writer role=researcher session=decide-2241 model=claude-haiku-5-5 -->\n${brief}`;
    expect(briefTextOf(filed.replace(/\n/g, "\r\n"))).toBe(brief);
  });
});

describe("the brief digest", () => {
  it("is the same for the same brief, and changes when the brief changes", () => {
    expect(briefDigest(brief)).toBe(briefDigest(brief));
    expect(briefDigest(brief)).toMatch(/^[0-9a-f]{64}$/);
    expect(briefDigest(`${brief}!`)).not.toBe(briefDigest(brief));
  });

  it("reads a brief the same whatever its line endings, so a re-saved brief is still unchanged", () => {
    expect(briefDigest(brief.replace(/\n/g, "\r\n"))).toBe(briefDigest(brief));
  });
});
