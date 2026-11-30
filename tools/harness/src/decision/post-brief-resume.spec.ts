import { beforeEach, describe, expect, it, vi } from "vitest";
import { senderFrom, withoutSender, type Sender } from "../sender/index.js";
import { parseBrief, type DecisionBrief } from "./brief.js";
import { briefDigest, briefTextOf, renderBrief } from "./markers.js";
import { BRIEF_LABEL, postBrief, type BriefPorts } from "./post-brief.js";
import { recordSupersession } from "./post-supersession.js";

// A rerun of a brief with --supersedes (#2777): when the same brief is already filed, the rerun files nothing and
// records only the event a failed run left out. postBrief is the unit; its collaborators are mocked (ADR 0098).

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
  briefTextOf: vi.fn(),
  renderBrief: vi.fn(),
}));
vi.mock("./post-supersession.js", () => ({
  checkSuperseded: vi.fn(),
  recordSupersession: vi.fn(),
}));

const ENV = {
  KORE_ROLE: "researcher",
  KORE_AGENT: "decide-2251",
  KORE_MODEL: "claude-haiku-5-5",
};
const ISSUE_URL = "https://github.com/corekraft/kore/issues/2600";
const BODY = "### Question\n\nWhich store holds the backups?";
const RENDERED = "RENDERED BRIEF BODY";
const TITLE = "Decision: Which store holds the backups?";
const SENDER: Sender = {
  command: "decision post brief",
  session: { role: "researcher", name: "decide-2251" },
};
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
/** The body the first session filed: its sender line, its writer marker, then the brief's text (#2777). */
const FILED_BODY = `sender: researcher decide-2251 (decision post brief)\n<!-- decision-writer role=researcher session=decide-2251 model=claude-haiku-5-5 -->\n${BODY}`;
const FILED_BRIEF = {
  number: 2600,
  url: ISSUE_URL,
  title: TITLE,
  body: FILED_BODY,
};

function portsFor() {
  const file = vi.fn<BriefPorts["file"]>(() =>
    Promise.resolve({ number: 2600, url: ISSUE_URL }),
  );
  const record = vi.fn<BriefPorts["record"]>(() =>
    Promise.resolve({ ok: true as const }),
  );
  const filedWithTitle = vi.fn<BriefPorts["filedWithTitle"]>(() =>
    Promise.resolve({ issues: [] }),
  );
  const briefRecorded = vi.fn<BriefPorts["briefRecorded"]>(() =>
    Promise.resolve(false),
  );
  const ports: BriefPorts = {
    env: ENV,
    file,
    record,
    issueLabels: vi.fn(() => Promise.resolve({ labels: [BRIEF_LABEL] })),
    supersede: vi.fn(() => Promise.resolve({ ok: true as const })),
    filedWithTitle,
    briefRecorded,
  };
  return { ports, file, record, filedWithTitle, briefRecorded };
}

beforeEach(() => {
  vi.mocked(parseBrief).mockReturnValue({ brief: BRIEF });
  vi.mocked(senderFrom).mockReturnValue(SENDER);
  vi.mocked(withoutSender).mockImplementation((body) => body);
  vi.mocked(renderBrief).mockReturnValue(RENDERED);
  // The filed body's text is the brief's text, BODY; any other filed body keeps its own text, so it is a different brief.
  vi.mocked(briefTextOf).mockImplementation((body) =>
    body === FILED_BODY ? BODY : body,
  );
  // The digest is the text itself, so two briefs match exactly when their texts do.
  vi.mocked(briefDigest).mockImplementation((text) => text);
  vi.mocked(recordSupersession).mockResolvedValue(undefined);
});

describe("postBrief: a rerun finds the same brief already filed, and files nothing", () => {
  it("records only decision.superseded when the filed brief's event is on record", async () => {
    const { ports, file, record, filedWithTitle, briefRecorded } = portsFor();
    filedWithTitle.mockResolvedValueOnce({ issues: [FILED_BRIEF] });
    briefRecorded.mockResolvedValueOnce(true);

    const posted = await postBrief(ports, BODY, { supersedes: 2189 });

    expect(file).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
    expect(recordSupersession).toHaveBeenCalledWith(
      ports,
      { number: 2600, url: ISSUE_URL },
      2189,
    );
    expect(posted).toEqual({
      number: 2600,
      url: ISSUE_URL,
      category: "architecture",
      title: TITLE,
    });
  });

  it("records the missing decision.brief-posted before decision.superseded", async () => {
    const { ports, file, record, filedWithTitle, briefRecorded } = portsFor();
    filedWithTitle.mockResolvedValueOnce({ issues: [FILED_BRIEF] });
    briefRecorded.mockResolvedValueOnce(false);

    await postBrief(ports, BODY, { supersedes: 2189 });

    expect(file).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith({
      number: 2600,
      label: "architecture",
      role: "researcher",
      session: "decide-2251",
      writerModel: "claude-haiku-5-5",
    });
    expect(
      vi.mocked(recordSupersession).mock.invocationCallOrder[0],
    ).toBeGreaterThan(record.mock.invocationCallOrder[0] ?? Number.NaN);
  });

  it("looks for filed briefs by title only when the brief names the decision it supersedes", async () => {
    const { ports, filedWithTitle } = portsFor();

    await postBrief(ports, BODY);

    expect(filedWithTitle).not.toHaveBeenCalled();
  });
});

describe("postBrief: a rerun from another session finds the brief the first session filed (#2777)", () => {
  it("files nothing when another session on another model reruns the same brief text, and records nothing new", async () => {
    const { ports, file, record, filedWithTitle, briefRecorded } = portsFor();
    vi.mocked(senderFrom).mockReturnValue({
      command: "decision post brief",
      session: { role: "researcher", name: "decide-2777" },
    });
    filedWithTitle.mockResolvedValueOnce({ issues: [FILED_BRIEF] });
    briefRecorded.mockResolvedValueOnce(true);

    const posted = await postBrief(
      {
        ...ports,
        env: {
          KORE_ROLE: "researcher",
          KORE_AGENT: "decide-2777",
          KORE_MODEL: "claude-sonnet-4-6",
        },
      },
      BODY,
      { supersedes: 2189 },
    );

    expect(file).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
    expect(posted.number).toBe(2600);
  });
});

describe("postBrief: a brief not yet filed, or filed differently, is filed as usual", () => {
  it("files the brief when no filed issue has the same title and body, looking before filing", async () => {
    const { ports, file, record, filedWithTitle } = portsFor();
    filedWithTitle.mockResolvedValueOnce({
      issues: [
        { ...FILED_BRIEF, body: "an earlier brief with other text" },
        { ...FILED_BRIEF, title: "Decision: Which cache is kept?" },
      ],
    });

    await postBrief(ports, BODY, { supersedes: 2189 });

    expect(filedWithTitle).toHaveBeenCalledWith(TITLE);
    expect(vi.mocked(filedWithTitle).mock.invocationCallOrder[0]).toBeLessThan(
      file.mock.invocationCallOrder[0] ?? Number.NaN,
    );
    expect(file).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ number: 2600 }),
    );
  });

  it("files the brief when nothing is filed under its title", async () => {
    const { ports, file, filedWithTitle } = portsFor();

    await postBrief(ports, BODY, { supersedes: 2189 });

    expect(filedWithTitle).toHaveBeenCalledWith(TITLE);
    expect(file).toHaveBeenCalledTimes(1);
  });
});

describe("postBrief: a rerun refused by GitHub or by the ledger says what to do", () => {
  it("refuses, with nothing filed or recorded, when GitHub cannot list the filed briefs", async () => {
    const { ports, file, record, filedWithTitle } = portsFor();
    filedWithTitle.mockResolvedValueOnce({
      error: "gh issue list failed: boom. Check `gh auth status`, then rerun.",
    });

    await expect(postBrief(ports, BODY, { supersedes: 2189 })).rejects.toThrow(
      "gh issue list failed: boom. Check `gh auth status`, then rerun.",
    );
    expect(file).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
    expect(recordSupersession).not.toHaveBeenCalled();
  });

  it("refuses with the URL and supersedes nothing, when the missing brief-posted event is refused again", async () => {
    const { ports, file, record, filedWithTitle, briefRecorded } = portsFor();
    filedWithTitle.mockResolvedValueOnce({ issues: [FILED_BRIEF] });
    briefRecorded.mockResolvedValueOnce(false);
    record.mockResolvedValueOnce({ ok: false, message: "the ledger is full." });

    await expect(postBrief(ports, BODY, { supersedes: 2189 })).rejects.toThrow(
      new RegExp(
        `${ISSUE_URL}[\\s\\S]*not recorded[\\s\\S]*the ledger is full`,
      ),
    );
    expect(file).not.toHaveBeenCalled();
    expect(recordSupersession).not.toHaveBeenCalled();
  });
});
