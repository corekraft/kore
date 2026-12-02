import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  APPROVAL_REFUSAL,
  carriesApproval,
  formatSender,
  senderFrom,
  withoutSender,
  type Sender,
} from "../sender/index.js";
import { modelOf } from "./post-brief.js";
import { postReading, type ReadingPorts } from "./post.js";

// postReading is the unit: the sender reader, the approval check, the model reader and the sender formatter are
// mocked, so each test asserts what postReading does with their results (ADR 0098). The verdict is tested in
// post-verdict.spec.ts; the constants and the DecisionError class are real.

vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  carriesApproval: vi.fn(),
  formatSender: vi.fn(),
  senderFrom: vi.fn(),
  withoutSender: vi.fn(),
}));
vi.mock("./post-brief.js", () => ({ modelOf: vi.fn() }));
vi.mock("./markers.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markers.js")>()),
  briefDigest: vi.fn(),
  parseWriterMarker: vi.fn(),
}));
vi.mock("./verdict-once.js", () => ({ postOnce: vi.fn() }));
vi.mock("./verdict-rerun.js", () => ({ postOrResume: vi.fn() }));
vi.mock("./verdict-input.js", () => ({ parseVerdictInput: vi.fn() }));

const SENDER: Sender = {
  command: "decision post reading",
  session: { role: "researcher", name: "decide-2777" },
};
const ENV = { KORE_MODEL: "claude-haiku-5-5" };

function portsFor(): ReadingPorts & { comment: ReturnType<typeof vi.fn> } {
  return {
    env: ENV,
    comment: vi.fn(() =>
      Promise.resolve("https://github.com/o/r/issues/2259#c1"),
    ),
    marker: vi.fn(() => "MARKER"),
  };
}

beforeEach(() => {
  vi.mocked(carriesApproval).mockReturnValue(false);
  vi.mocked(senderFrom).mockReturnValue(SENDER);
  vi.mocked(formatSender).mockReturnValue("SENDER LINE");
  vi.mocked(withoutSender).mockImplementation((body) => body);
  vi.mocked(modelOf).mockReturnValue("claude-haiku-5-5");
});

describe("postReading: a reading is posted as one sender-lined comment", () => {
  it("posts the sender line, the model marker and the reading as one comment, and returns its URL", async () => {
    const ports = portsFor();

    expect(await postReading(ports, "the reading")).toEqual({
      url: "https://github.com/o/r/issues/2259#c1",
    });
    expect(ports.comment).toHaveBeenCalledWith(
      "SENDER LINE\nMARKER\nthe reading",
    );
  });
});

describe("postReading: refusals post nothing", () => {
  it("refuses an empty reading, saying to write it on stdin, with no comment", async () => {
    const ports = portsFor();
    vi.mocked(withoutSender).mockReturnValue("   ");

    await expect(postReading(ports, "   ")).rejects.toThrow(
      "The reading is empty, so nothing is posted. Write the reading on stdin, then rerun.",
    );
    expect(ports.comment).not.toHaveBeenCalled();
  });

  it("refuses a body that carries guardrail approval syntax, with the reader's refusal and no comment", async () => {
    const ports = portsFor();
    vi.mocked(carriesApproval).mockReturnValue(true);

    await expect(postReading(ports, "approve")).rejects.toThrow(
      APPROVAL_REFUSAL,
    );
    expect(ports.comment).not.toHaveBeenCalled();
  });

  it("refuses a session that cannot be named, with the reader's own message and no comment", async () => {
    const ports = portsFor();
    vi.mocked(senderFrom).mockReturnValue({
      error: "KORE_ROLE is not set, so the sender cannot be named.",
    });

    await expect(postReading(ports, "the reading")).rejects.toThrow(
      "KORE_ROLE is not set, so the sender cannot be named.",
    );
    expect(ports.comment).not.toHaveBeenCalled();
  });
});
