import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  carriesApproval,
  senderFrom,
  withoutSender,
  type Sender,
} from "../sender/index.js";
import { parseBrief, type DecisionBrief } from "./brief.js";
import { DecisionError } from "./decision.js";
import { briefDigest, briefTextOf, renderBrief } from "./markers.js";
import { BRIEF_LABEL, postBrief, type BriefPorts } from "./post-brief.js";
import { closeSuperseded, refuseDuplicate } from "./post-dedupe.js";
import { checkSuperseded, recordSupersession } from "./post-supersession.js";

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
vi.mock("./post-dedupe.js", () => ({
  refuseDuplicate: vi.fn(),
  closeSuperseded: vi.fn(),
}));
vi.mock("./post-supersession.js", () => ({
  checkSuperseded: vi.fn(),
  recordSupersession: vi.fn(),
}));

const ENV = {
  KORE_ROLE: "researcher",
  KORE_AGENT: "decide-2777",
  KORE_MODEL: "claude-haiku-5-5",
};
const ISSUE_URL = "https://github.com/corekraft/kore/issues/2600";
const BODY = "### Question\n\nWhich store holds the backups?";
const SENDER: Sender = {
  command: "decision post brief",
  session: { role: "researcher", name: "decide-2777" },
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

function portsFor() {
  const file = vi.fn<BriefPorts["file"]>(() =>
    Promise.resolve({ number: 2600, url: ISSUE_URL }),
  );
  const record = vi.fn<BriefPorts["record"]>(() =>
    Promise.resolve({ ok: true as const }),
  );
  const issueLabels = vi.fn<BriefPorts["issueLabels"]>(() =>
    Promise.resolve({ labels: [BRIEF_LABEL] }),
  );
  const supersede = vi.fn<BriefPorts["supersede"]>(() =>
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
    issueLabels,
    supersede,
    filedWithTitle,
    briefRecorded,
    openBriefs: vi.fn(),
    supersessionRecorded: vi.fn(() => Promise.resolve(false)),
    closeBrief: vi.fn(),
    dependentsOf: vi.fn(),
    addBlocker: vi.fn(),
  };
  return { ports, file, record };
}

beforeEach(() => {
  vi.mocked(parseBrief).mockReturnValue({ brief: BRIEF });
  vi.mocked(carriesApproval).mockReturnValue(false);
  vi.mocked(senderFrom).mockReturnValue(SENDER);
  vi.mocked(withoutSender).mockImplementation((body) => body);
  vi.mocked(renderBrief).mockReturnValue("RENDERED BRIEF BODY");
  vi.mocked(checkSuperseded).mockResolvedValue(undefined);
  vi.mocked(recordSupersession).mockResolvedValue(undefined);
  vi.mocked(briefDigest).mockImplementation((text) => text);
  vi.mocked(briefTextOf).mockImplementation((body) => body);
});

describe("postBrief: a brief that names the decision it supersedes", () => {
  it("checks the earlier issue against the shape:decision label before anything is filed", async () => {
    const { ports, file } = portsFor();

    await postBrief(ports, BODY, { supersedes: 2189 });

    expect(checkSuperseded).toHaveBeenCalledWith(ports, 2189, BRIEF_LABEL);
    expect(vi.mocked(checkSuperseded).mock.invocationCallOrder[0]).toBeLessThan(
      file.mock.invocationCallOrder[0] ?? Number.NaN,
    );
  });

  it("records the supersession after decision.brief-posted, naming the filed brief and the earlier issue", async () => {
    const { ports, record } = portsFor();

    await postBrief(ports, BODY, { supersedes: 2189 });

    expect(recordSupersession).toHaveBeenCalledWith(
      ports,
      { number: 2600, url: ISSUE_URL },
      2189,
    );
    expect(
      vi.mocked(recordSupersession).mock.invocationCallOrder[0],
    ).toBeGreaterThan(record.mock.invocationCallOrder[0] ?? Number.NaN);
  });

  it("files and records nothing when the earlier issue is refused", async () => {
    const { ports, file, record } = portsFor();
    vi.mocked(checkSuperseded).mockRejectedValueOnce(
      new DecisionError("Issue #2189 is not a shape:decision issue."),
    );

    await expect(postBrief(ports, BODY, { supersedes: 2189 })).rejects.toThrow(
      "Issue #2189 is not a shape:decision issue.",
    );
    expect(file).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
    expect(recordSupersession).not.toHaveBeenCalled();
  });

  it("checks no earlier issue and records no supersession for a brief that names none", async () => {
    const { ports } = portsFor();

    await postBrief(ports, BODY);

    expect(checkSuperseded).not.toHaveBeenCalled();
    expect(recordSupersession).not.toHaveBeenCalled();
  });

  it("passes on the refusal when the supersession is not recorded, after the brief is filed", async () => {
    const { ports, file } = portsFor();
    vi.mocked(recordSupersession).mockRejectedValueOnce(
      new DecisionError("the brief was filed, but not its supersession."),
    );

    await expect(postBrief(ports, BODY, { supersedes: 2189 })).rejects.toThrow(
      "the brief was filed, but not its supersession.",
    );
    expect(file).toHaveBeenCalledTimes(1);
  });
});

describe("postBrief: decision-brief-dedupe", () => {
  const DEDUPE = { dedupe: true, supersedes: 2189 };

  it("checks for an open brief on the first unblocked ticket before filing", async () => {
    const { ports, file } = portsFor();

    await postBrief(ports, BODY, DEDUPE);

    expect(refuseDuplicate).toHaveBeenCalledWith(ports, 101, 2189);
    expect(vi.mocked(refuseDuplicate).mock.invocationCallOrder[0]).toBeLessThan(
      file.mock.invocationCallOrder[0] ?? Number.NaN,
    );
  });

  it("files nothing when the duplicate check refuses", async () => {
    const { ports, file } = portsFor();
    vi.mocked(refuseDuplicate).mockRejectedValueOnce(
      new DecisionError("open brief #3253"),
    );

    await expect(postBrief(ports, BODY, { dedupe: true })).rejects.toThrow(
      "#3253",
    );
    expect(file).not.toHaveBeenCalled();
  });

  it("closes the earlier brief after its supersession is recorded", async () => {
    const { ports } = portsFor();

    await postBrief(ports, BODY, DEDUPE);

    expect(closeSuperseded).toHaveBeenCalledWith(
      ports,
      SENDER,
      { number: 2600, url: ISSUE_URL },
      2189,
    );
    expect(
      vi.mocked(closeSuperseded).mock.invocationCallOrder[0],
    ).toBeGreaterThan(
      vi.mocked(recordSupersession).mock.invocationCallOrder[0] ?? Number.NaN,
    );
  });
});

describe("postBrief: decision-brief-dedupe and a brief already filed", () => {
  const DEDUPE = { dedupe: true, supersedes: 2189 };

  it("closes the earlier brief for a newer one already filed, without a duplicate check", async () => {
    const { ports, file } = portsFor();
    vi.mocked(ports.filedWithTitle).mockResolvedValueOnce({
      issues: [
        {
          number: 2600,
          url: ISSUE_URL,
          title: "Decision: Which store holds the backups?",
          body: BODY,
        },
      ],
    });

    await postBrief(ports, BODY, DEDUPE);

    expect(file).not.toHaveBeenCalled();
    expect(refuseDuplicate).not.toHaveBeenCalled();
    expect(closeSuperseded).toHaveBeenCalled();
  });

  it("records no second decision.superseded on a rerun, and still closes", async () => {
    const { ports } = portsFor();
    vi.mocked(ports.supersessionRecorded).mockResolvedValueOnce(true);
    vi.mocked(recordSupersession).mockClear();

    await postBrief(ports, BODY, DEDUPE);

    expect(ports.supersessionRecorded).toHaveBeenCalledWith(2600, 2189);
    expect(recordSupersession).not.toHaveBeenCalled();
    expect(closeSuperseded).toHaveBeenCalled();
  });

  it("never takes the superseded brief itself as the newer one already filed", async () => {
    const { ports, file } = portsFor();
    vi.mocked(ports.filedWithTitle).mockResolvedValueOnce({
      issues: [
        {
          number: 2189,
          url: ISSUE_URL,
          title: "Decision: Which store holds the backups?",
          body: BODY,
        },
      ],
    });

    await postBrief(ports, BODY, DEDUPE);

    expect(file).toHaveBeenCalled();
  });

  it("with the flag off, checks for no duplicate and closes nothing", async () => {
    const { ports } = portsFor();

    await postBrief(ports, BODY, { supersedes: 2189 });
    await postBrief(ports, BODY);

    expect(refuseDuplicate).not.toHaveBeenCalled();
    expect(closeSuperseded).not.toHaveBeenCalled();
  });
});
