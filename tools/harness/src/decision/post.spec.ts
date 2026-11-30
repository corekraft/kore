import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  APPROVAL_REFUSAL,
  carriesApproval,
  senderFrom,
  withoutSender,
  type Sender,
} from "../sender/index.js";
import { parseBrief, type DecisionBrief } from "./brief.js";
import { DecisionError } from "./decision.js";
import { renderBrief, type Writer } from "./markers.js";
import { BRIEF_LABEL, postBrief, type BriefPorts } from "./post.js";

// postBrief is the unit: the sender reader, the approval check, the brief parser and the marker
// renderer are mocked, so each test asserts what postBrief does with their results (ADR 0098).

vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  carriesApproval: vi.fn(),
  formatSender: vi.fn(),
  senderFrom: vi.fn(),
  withoutSender: vi.fn(),
}));
vi.mock("./brief.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./brief.js")>()),
  parseBrief: vi.fn(),
}));
vi.mock("./markers.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markers.js")>()),
  briefDigest: vi.fn(),
  parseWriterMarker: vi.fn(),
  renderBrief: vi.fn(),
}));
vi.mock("./verdict-input.js");
vi.mock("./verdict-once.js");
vi.mock("./verdict-rerun.js");

const ENV = {
  KORE_ROLE: "researcher",
  KORE_AGENT: "decide-2251",
  KORE_MODEL: "claude-haiku-5-5",
};
const ISSUE_URL = "https://github.com/corekraft/kore/issues/2600";
const BODY = "### Question\n\nWhich store holds the backups?";
const SENDER: Sender = {
  command: "decision post brief",
  session: { role: "researcher", name: "decide-2251" },
};
const WRITER: Writer = {
  role: "researcher",
  session: "decide-2251",
  model: "claude-haiku-5-5",
};
const RENDERED = "RENDERED BRIEF BODY";
const BRIEF: DecisionBrief = {
  question: "Which store holds the backups?",
  category: "architecture",
  options: ["A: the object store, costs more", "B: the local disk, costs less"],
  evidence: ["#2246"],
  recommendation: "Option A, because the restore drill needs it.",
  tests: {
    flagOrNoChange: true,
    revertable: false,
    noExternalEffect: true,
    destroysNothing: false,
  },
  reversibility: "A flag, behind which the store is read but not written.",
  unblocks: [101, 102],
  default: { kind: "dated", option: "B", date: "2026-12-10" },
};

function portsFor(env: Readonly<Record<string, string | undefined>> = ENV) {
  const file = vi.fn<BriefPorts["file"]>(() =>
    Promise.resolve({ number: 2600, url: ISSUE_URL }),
  );
  const record = vi.fn<BriefPorts["record"]>(() =>
    Promise.resolve({ ok: true as const }),
  );
  const ports: BriefPorts = { env, file, record };
  return { ports, file, record };
}

beforeEach(() => {
  vi.mocked(parseBrief).mockReturnValue({ brief: BRIEF });
  vi.mocked(carriesApproval).mockReturnValue(false);
  vi.mocked(senderFrom).mockReturnValue(SENDER);
  vi.mocked(withoutSender).mockImplementation((body) => body);
  vi.mocked(renderBrief).mockReturnValue(RENDERED);
});

describe("postBrief: a complete brief is filed", () => {
  it("files it as a shape:decision issue titled with the question", async () => {
    const { ports, file } = portsFor();

    await postBrief(ports, BODY);

    expect(BRIEF_LABEL).toBe("shape:decision");
    expect(file).toHaveBeenCalledWith({
      title: "Decision: Which store holds the backups?",
      label: "shape:decision",
      body: RENDERED,
    });
  });

  it("titles the issue with the question on one line, trimmed", async () => {
    vi.mocked(parseBrief).mockReturnValue({
      brief: { ...BRIEF, question: "  Which store\nholds the backups?  " },
    });
    const { ports, file } = portsFor();

    await postBrief(ports, BODY);

    expect(file.mock.calls[0]?.[0].title).toBe(
      "Decision: Which store holds the backups?",
    );
  });

  it("renders the body from the sender, the writer and the text without its sender line", async () => {
    vi.mocked(withoutSender).mockReturnValue("the brief text\n");
    const { ports, file } = portsFor();

    await postBrief(ports, BODY);

    expect(withoutSender).toHaveBeenCalledWith(BODY);
    expect(renderBrief).toHaveBeenCalledWith(SENDER, WRITER, "the brief text");
    expect(file.mock.calls[0]?.[0].body).toBe(RENDERED);
  });

  it("reads CRLF line endings as LF before it strips the sender line", async () => {
    const { ports } = portsFor();

    await postBrief(ports, "line one\r\nline two");

    expect(withoutSender).toHaveBeenCalledWith("line one\nline two");
  });
});

describe("postBrief: what it reads, and checks, before it files", () => {
  it("reads the sender from the spawn environment, as the decision post brief command", async () => {
    const { ports } = portsFor();

    await postBrief(ports, BODY);

    expect(senderFrom).toHaveBeenCalledWith(ENV, "decision post brief");
  });

  it("hands the body to the brief parser with research-first off when no setting is given, as on main", async () => {
    const { ports } = portsFor();

    await postBrief(ports, BODY);

    expect(parseBrief).toHaveBeenCalledWith(BODY, { researchFirst: false });
  });

  it("hands the body to the brief parser with research-first on when the caller turns the flag on", async () => {
    const { ports } = portsFor();

    await postBrief(ports, BODY, { researchFirst: true });

    expect(parseBrief).toHaveBeenCalledWith(BODY, { researchFirst: true });
  });

  it("hands the body to the brief parser with research-first off when the caller turns the flag off", async () => {
    const { ports } = portsFor();

    await postBrief(ports, BODY, { researchFirst: false });

    expect(parseBrief).toHaveBeenCalledWith(BODY, { researchFirst: false });
  });

  it("checks the body for guardrail approval syntax", async () => {
    const { ports } = portsFor();

    await postBrief(ports, BODY);

    expect(carriesApproval).toHaveBeenCalledWith(BODY);
  });
});

describe("postBrief: what it records and returns", () => {
  it("records decision.brief-posted with the issue, its category, and the role, session and model", async () => {
    const { ports, record } = portsFor();

    await postBrief(ports, BODY);

    expect(record).toHaveBeenCalledWith({
      number: 2600,
      label: "architecture",
      role: "researcher",
      session: "decide-2251",
      writerModel: "claude-haiku-5-5",
    });
  });

  it("takes the writer's model from the environment's KORE_MODEL, not from the body", async () => {
    const { ports } = portsFor({ ...ENV, KORE_MODEL: "claude-opus-5-1" });

    await postBrief(ports, BODY);

    expect(renderBrief).toHaveBeenCalledWith(
      SENDER,
      {
        role: "researcher",
        session: "decide-2251",
        model: "claude-opus-5-1",
      },
      expect.any(String),
    );
  });

  it("returns the new issue's number and URL, with the category and title", async () => {
    const { ports } = portsFor();

    expect(await postBrief(ports, BODY)).toEqual({
      number: 2600,
      url: ISSUE_URL,
      category: "architecture",
      title: "Decision: Which store holds the backups?",
    });
  });
});

describe("postBrief: an incomplete brief files and records nothing", () => {
  it("refuses an incomplete brief, naming the missing field, with no GitHub write", async () => {
    vi.mocked(parseBrief).mockReturnValue({
      missing: [{ field: "question", reason: "the question is empty." }],
    });
    const { ports, file, record } = portsFor();

    await expect(postBrief(ports, BODY)).rejects.toThrow(
      /Question: the question is empty\./,
    );
    expect(file).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("names every missing field in one refusal, not only the first", async () => {
    vi.mocked(parseBrief).mockReturnValue({
      missing: [
        { field: "question", reason: "the question is empty." },
        { field: "unblocks", reason: "list the issue numbers." },
      ],
    });
    const { ports, file } = portsFor();

    await expect(postBrief(ports, BODY)).rejects.toThrow(
      /- Question: the question is empty\.\n- Unblocks: list the issue numbers\./,
    );
    expect(file).not.toHaveBeenCalled();
  });
});

describe("postBrief: a session that cannot be named files and records nothing", () => {
  it("refuses the sender the environment could not name, with the reader's own message", async () => {
    vi.mocked(senderFrom).mockReturnValue({
      error: "KORE_AGENT is not set, so the session has no name.",
    });
    const { ports, file } = portsFor();

    await expect(postBrief(ports, BODY)).rejects.toThrow(
      new DecisionError("KORE_AGENT is not set, so the session has no name."),
    );
    expect(file).not.toHaveBeenCalled();
  });

  it("refuses a sender with no session, since the brief could not name who wrote it", async () => {
    vi.mocked(senderFrom).mockReturnValue({ command: "decision post brief" });
    const { ports, file } = portsFor();

    await expect(postBrief(ports, BODY)).rejects.toThrow(
      /harness session spawn/,
    );
    expect(file).not.toHaveBeenCalled();
  });

  it("refuses a session with no recorded model, and names how to spawn one", async () => {
    const { ports, file } = portsFor({
      KORE_ROLE: "researcher",
      KORE_AGENT: "decide-2251",
    });

    await expect(postBrief(ports, BODY)).rejects.toThrow(
      /KORE_MODEL is not set[\s\S]*harness session spawn/,
    );
    expect(file).not.toHaveBeenCalled();
  });

  it("refuses a model name the marker cannot carry", async () => {
    const { ports, file } = portsFor({
      ...ENV,
      KORE_MODEL: "Claude Haiku 5.5",
    });

    await expect(postBrief(ports, BODY)).rejects.toThrow(
      /KORE_MODEL "Claude Haiku 5\.5" is not a model name/,
    );
    expect(file).not.toHaveBeenCalled();
  });

  it("refuses a body that carries guardrail approval syntax, with the reader's refusal", async () => {
    vi.mocked(carriesApproval).mockReturnValue(true);
    const { ports, file } = portsFor();

    await expect(postBrief(ports, BODY)).rejects.toThrow(APPROVAL_REFUSAL);
    expect(file).not.toHaveBeenCalled();
  });

  it("says the issue was filed but not recorded, with its URL, and not to file it again", async () => {
    const { ports, file, record } = portsFor();
    record.mockResolvedValueOnce({ ok: false, message: "the ledger is full." });

    await expect(postBrief(ports, BODY)).rejects.toThrow(
      new RegExp(
        `${ISSUE_URL}[\\s\\S]*not recorded[\\s\\S]*Do not file it again`,
      ),
    );
    expect(file).toHaveBeenCalledTimes(1);
  });
});

describe("postBrief with decision-research-first on: only a researcher session posts a brief", () => {
  it.each(["challenger", "judge", "writer"])(
    "refuses a brief from a %s session, naming its role and the researcher spawn, with nothing filed or recorded",
    async (role) => {
      vi.mocked(senderFrom).mockReturnValue({
        command: "decision post brief",
        session: { role, name: "decide-2251" },
      });
      const { ports, file, record } = portsFor();

      await expect(
        postBrief(ports, BODY, { researchFirst: true }),
      ).rejects.toThrow(
        new DecisionError(
          `Only a researcher session posts a brief, and this session's role is ${role}. Post the brief from a researcher spawned with \`harness session spawn\`, then rerun.`,
        ),
      );
      expect(file).not.toHaveBeenCalled();
      expect(record).not.toHaveBeenCalled();
    },
  );

  it("files a researcher's brief and records it", async () => {
    const { ports, file, record } = portsFor();

    await postBrief(ports, BODY, { researchFirst: true });

    expect(file).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledTimes(1);
  });
});

describe("postBrief with decision-research-first off: any role posts a brief, as on main", () => {
  it("files a challenger's brief and records it when the flag is off", async () => {
    vi.mocked(senderFrom).mockReturnValue({
      command: "decision post brief",
      session: { role: "challenger", name: "decide-2251" },
    });
    const { ports, file, record } = portsFor();

    await postBrief(ports, BODY, { researchFirst: false });

    expect(file).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledTimes(1);
  });
});
