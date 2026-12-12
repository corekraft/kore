import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  carriesApproval,
  senderFrom,
  withoutSender,
  type Sender,
} from "../sender/index.js";
import { parseBrief, type DecisionBrief } from "./brief.js";
import { renderBrief } from "./markers.js";
import { postBrief, type BriefPorts } from "./post-brief.js";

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
vi.mock("./post-dedupe.js", () => ({
  closeSuperseded: vi.fn(),
  refuseDuplicate: vi.fn(),
}));

const ENV = {
  KORE_ROLE: "researcher",
  KORE_AGENT: "decide-2251",
  KORE_MODEL: "claude-haiku-5-5",
};
const BODY = "### Question\n\nWhich store holds the backups?";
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

function portsFor(): BriefPorts {
  return {
    env: ENV,
    file: vi.fn<BriefPorts["file"]>(() =>
      Promise.resolve({
        number: 2600,
        url: "https://github.com/corekraft/kore/issues/2600",
      }),
    ),
    record: vi.fn<BriefPorts["record"]>(() =>
      Promise.resolve({ ok: true as const }),
    ),
    issueLabels: vi.fn<BriefPorts["issueLabels"]>(() =>
      Promise.resolve({ labels: ["shape:decision"] }),
    ),
    supersede: vi.fn<BriefPorts["supersede"]>(() =>
      Promise.resolve({ ok: true as const }),
    ),
    filedWithTitle: vi.fn<BriefPorts["filedWithTitle"]>(() =>
      Promise.resolve({ issues: [] }),
    ),
    briefRecorded: vi.fn<BriefPorts["briefRecorded"]>(() =>
      Promise.resolve(false),
    ),
    openBriefs: vi.fn(),
    supersessionRecorded: vi.fn(),
    closeBrief: vi.fn(),
    dependentsOf: vi.fn(),
    addBlocker: vi.fn(),
  };
}

function briefWithQuestion(question: string): { brief: DecisionBrief } {
  return { brief: { ...BRIEF, question } };
}

beforeEach(() => {
  vi.mocked(parseBrief).mockReturnValue({ brief: BRIEF });
  vi.mocked(carriesApproval).mockReturnValue(false);
  vi.mocked(senderFrom).mockReturnValue(SENDER);
  vi.mocked(withoutSender).mockImplementation((body) => body);
  vi.mocked(renderBrief).mockReturnValue("RENDERED BRIEF BODY");
});

describe("postBrief: a title GitHub would refuse is caught before any GitHub call", () => {
  it("refuses a title of 257 characters, naming its length and the limit, with no GitHub call", async () => {
    vi.mocked(parseBrief).mockReturnValue(briefWithQuestion("q".repeat(247)));
    const ports = portsFor();

    await expect(postBrief(ports, BODY)).rejects.toThrow(
      /Question: the issue title would be 257 characters, and GitHub allows at most 256\./,
    );
    expect(ports.file).not.toHaveBeenCalled();
    expect(ports.record).not.toHaveBeenCalled();
    expect(ports.filedWithTitle).not.toHaveBeenCalled();
  });

  it("files a title of exactly 256 characters", async () => {
    vi.mocked(parseBrief).mockReturnValue(briefWithQuestion("q".repeat(246)));
    const ports = portsFor();

    await postBrief(ports, BODY);

    expect(ports.file).toHaveBeenCalledWith(
      expect.objectContaining({ title: `Decision: ${"q".repeat(246)}` }),
    );
  });
});
