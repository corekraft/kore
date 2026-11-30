import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  carriesApproval,
  senderFrom,
  withoutSender,
  type Sender,
} from "../sender/index.js";
import { parseBrief, type DecisionBrief } from "./brief.js";
import { DecisionError } from "./decision.js";
import { renderBrief } from "./markers.js";
import { BRIEF_LABEL, postBrief, type BriefPorts } from "./post-brief.js";

// postBrief is the unit with decision-research-first on (#2471): only a researcher session posts a brief. Every module it
// imports that has behaviour is mocked, so each test asserts what postBrief does with their results (ADR 0098). Only
// constants and the DecisionError class are real.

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

function portsFor() {
  const file = vi.fn<BriefPorts["file"]>(() =>
    Promise.resolve({ number: 2600, url: ISSUE_URL }),
  );
  const record = vi.fn<BriefPorts["record"]>(() =>
    Promise.resolve({ ok: true as const }),
  );
  const ports: BriefPorts = {
    env: ENV,
    file,
    record,
    issueLabels: vi.fn(() => Promise.resolve({ labels: [BRIEF_LABEL] })),
    supersede: vi.fn(() => Promise.resolve({ ok: true as const })),
    filedWithTitle: vi.fn(() => Promise.resolve({ issues: [] })),
    briefRecorded: vi.fn(() => Promise.resolve(false)),
  };
  return { ports, file, record };
}

beforeEach(() => {
  vi.mocked(parseBrief).mockReturnValue({ brief: BRIEF });
  vi.mocked(carriesApproval).mockReturnValue(false);
  vi.mocked(senderFrom).mockReturnValue(SENDER);
  vi.mocked(withoutSender).mockImplementation((body) => body);
  vi.mocked(renderBrief).mockReturnValue(RENDERED);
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
