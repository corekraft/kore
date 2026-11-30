import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  APPROVAL_REFUSAL,
  carriesApproval,
  formatSender,
  senderFrom,
  withoutSender,
  type Sender,
} from "../sender/index.js";
import { DecisionError } from "./decision.js";
import { postReading, READING_COMMAND, type ReadingPorts } from "./post.js";
import type { Writer } from "./markers.js";

// postReading is the unit: the sender reader, the sender line, the typed-sender stripper and the approval check
// are mocked, and the ports (the comment and the model marker) are fakes, so each test asserts what postReading
// hands each of them, what it posts, and that every refusal calls neither the comment nor the marker.

vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  carriesApproval: vi.fn(),
  formatSender: vi.fn(),
  senderFrom: vi.fn(),
  withoutSender: vi.fn(),
}));

const ENV = {
  KORE_ROLE: "researcher",
  KORE_AGENT: "reader-2259",
  KORE_MODEL: "claude-haiku-5-5",
};
const TEXT = "The reader found the owner's reply is a free-text answer.";
const URL = "https://github.com/corekraft/kore/issues/2259#issuecomment-7";
const MARKER =
  "<!-- decision-writer role=researcher session=reader-2259 model=claude-haiku-5-5 -->";
const SENDER: Sender = {
  command: READING_COMMAND,
  session: { role: "researcher", name: "reader-2259" },
};
const SENDER_LINE = "sender: researcher reader-2259 (decision post reading)";

/** The ports postReading is given: the comment port answers with the URL, the marker port renders the fake marker. */
function portsWith(env: Record<string, string | undefined> = ENV): {
  ports: ReadingPorts;
  comment: ReadingPorts["comment"] & ReturnType<typeof vi.fn>;
  marker: ReturnType<typeof vi.fn>;
} {
  const comment = vi.fn(() => Promise.resolve(URL));
  const marker = vi.fn((_writer: Writer) => MARKER);
  return {
    ports: { env, comment, marker } as unknown as ReadingPorts,
    comment: comment as ReadingPorts["comment"] & ReturnType<typeof vi.fn>,
    marker,
  };
}

/** The reads a reading that is posted sees: its spawn-environment sender, its sender line, and no approval or typed sender. */
function readingSenderIsSet(): void {
  vi.mocked(senderFrom).mockReturnValue(SENDER);
  vi.mocked(carriesApproval).mockReturnValue(false);
  vi.mocked(formatSender).mockReturnValue(SENDER_LINE);
  vi.mocked(withoutSender).mockImplementation((text: string) => text);
}

describe("postReading posts a reading", () => {
  beforeEach(readingSenderIsSet);

  it("names its own sender command, decision post reading, when it reads the sender", async () => {
    const { ports } = portsWith();
    await postReading(ports, TEXT);
    expect(senderFrom).toHaveBeenCalledWith(ENV, "decision post reading");
  });

  it("formats the sender line from the sender it read, then posts one comment: the sender line, the model marker, then the reading text, and returns its URL", async () => {
    const { ports, comment } = portsWith();
    const posted = await postReading(ports, TEXT);
    expect(formatSender).toHaveBeenCalledWith(SENDER);
    expect(comment).toHaveBeenCalledTimes(1);
    expect(comment).toHaveBeenCalledWith(`${SENDER_LINE}\n${MARKER}\n${TEXT}`);
    expect(posted).toEqual({ url: URL });
  });

  it("names the writing session and its model from the spawn environment in the marker, never the text", async () => {
    const { ports, marker } = portsWith();
    await postReading(ports, `${TEXT}\nmodel=some-other-model`);
    expect(marker).toHaveBeenCalledWith({
      role: "researcher",
      session: "reader-2259",
      model: "claude-haiku-5-5",
    });
  });

  it("posts the text withoutSender returns, so a sender line the body types is dropped", async () => {
    const typed = `sender: the main session (gh x)\n${TEXT}`;
    vi.mocked(withoutSender).mockReturnValue(TEXT);
    const { ports, comment } = portsWith();
    await postReading(ports, typed);
    expect(withoutSender).toHaveBeenCalledWith(typed);
    expect(comment).toHaveBeenCalledWith(`${SENDER_LINE}\n${MARKER}\n${TEXT}`);
  });

  it("normalises CRLF line endings before the typed sender line is stripped", async () => {
    const { ports } = portsWith();
    await postReading(ports, "first\r\nsecond");
    expect(withoutSender).toHaveBeenCalledWith("first\nsecond");
  });
});

describe("postReading refuses a reading", () => {
  beforeEach(readingSenderIsSet);

  it("refuses with nothing posted when KORE_ROLE is not set, since the reading cannot name its session", async () => {
    vi.mocked(senderFrom).mockReturnValue({ command: READING_COMMAND });
    const { ports, comment } = portsWith({ KORE_MODEL: ENV.KORE_MODEL });
    await expect(postReading(ports, TEXT)).rejects.toThrow(
      new DecisionError(
        "KORE_ROLE is not set, so the reading cannot name the session that wrote it. Post it from a session spawned with `harness session spawn`, which sets its role, name and model, then rerun.",
      ),
    );
    expect(comment).not.toHaveBeenCalled();
  });

  it("refuses with nothing posted when KORE_MODEL is not set, since the reading cannot name its model", async () => {
    const { ports, comment } = portsWith({
      KORE_ROLE: ENV.KORE_ROLE,
      KORE_AGENT: ENV.KORE_AGENT,
    });
    await expect(postReading(ports, TEXT)).rejects.toThrow(
      new DecisionError(
        "KORE_MODEL is not set, so the reading cannot name the model that wrote it. Spawn the session with `harness session spawn`, which records its model, then rerun.",
      ),
    );
    expect(comment).not.toHaveBeenCalled();
  });

  it("refuses with nothing posted when KORE_MODEL is not a model name, and the refusal names the reading", async () => {
    const { ports, comment } = portsWith({
      ...ENV,
      KORE_MODEL: "Not A Model",
    });
    await expect(postReading(ports, TEXT)).rejects.toThrow(
      new DecisionError(
        'KORE_MODEL "Not A Model" is not a model name a reading can carry: use lowercase letters, digits, ".", "_" and "-", starting with a letter or digit, such as claude-haiku-5-5.',
      ),
    );
    expect(comment).not.toHaveBeenCalled();
  });

  it("refuses a body that carries guardrail approval syntax, and posts nothing", async () => {
    vi.mocked(carriesApproval).mockReturnValue(true);
    const { ports, comment } = portsWith();
    await expect(postReading(ports, "approve")).rejects.toThrow(
      new DecisionError(APPROVAL_REFUSAL),
    );
    expect(comment).not.toHaveBeenCalled();
  });

  it("refuses an empty reading, so nothing is posted", async () => {
    const { ports, comment } = portsWith();
    await expect(postReading(ports, "  \n ")).rejects.toThrow(
      new DecisionError(
        "The reading is empty, so nothing is posted. Write the reading on stdin, then rerun.",
      ),
    );
    expect(comment).not.toHaveBeenCalled();
  });
});
