import { describe, expect, it, vi } from "vitest";
import type { DecisionBrief } from "./brief.js";
import { researcherBriefOf, researcherNameOf } from "./answer-researcher.js";
import { spawnOf } from "./answer-reading.js";
import { authoredByOwner } from "./owner-reply.js";

vi.mock("./answer-researcher.js", () => ({
  researcherBriefOf: vi.fn(),
  researcherNameOf: vi.fn(),
}));
vi.mock("./owner-reply.js", () => ({
  authoredByOwner: vi.fn(),
}));
vi.mock("./option-name.js");
vi.mock("../ledger/index.js", () => ({
  classifyDecisionReply: vi.fn(),
}));
vi.mock("../sender/index.js", () => ({
  readSender: vi.fn(),
}));
vi.mock("./post.js", () => ({
  READING_COMMAND: "decision post reading",
}));

const T1 = "2026-11-29T10:00:00.000Z";
const T2 = "2026-11-29T11:00:00.000Z";
const BRIEF: DecisionBrief = {
  question: "Which store holds the backups?",
  category: "product-scope",
  options: ["A: the object store, costs more", "B: the local disk, costs less"],
  evidence: ["#2222"],
  recommendation: "A: the object store, costs more",
  tests: {
    flagOrNoChange: true,
    revertable: true,
    noExternalEffect: true,
    destroysNothing: true,
  },
  reversibility: "Behind an off flag.",
  unblocks: [2301],
  default: { kind: "none" },
};

describe("spawnOf names the researcher for a reply and quotes that reply in its brief", () => {
  it("returns the spawn with the session named for the reply's time, and the brief built from the reply it quotes", () => {
    vi.mocked(authoredByOwner).mockReturnValue(true);
    vi.mocked(researcherNameOf).mockReturnValue("reading-2300-1795946400");
    vi.mocked(researcherBriefOf).mockReturnValue("BRIEF TEXT");

    const spawn = spawnOf(
      {
        issue: 2300,
        owner: "corekraft-owner",
        comments: [
          { body: "an older comment", at: T1, login: "corekraft-owner" },
          { body: "maybe, check the flag", at: T2, login: "corekraft-owner" },
        ],
      },
      Date.parse(T2),
      BRIEF,
    );

    expect(researcherNameOf).toHaveBeenCalledWith(2300, Date.parse(T2));
    expect(researcherBriefOf).toHaveBeenCalledWith(
      2300,
      "maybe, check the flag",
      BRIEF,
    );
    expect(spawn).toEqual({
      outcome: "spawn",
      issue: 2300,
      name: "reading-2300-1795946400",
      brief: "BRIEF TEXT",
      reason:
        "one researcher reads the owner's reply on #2300 back; nothing closes until its reading is posted",
    });
  });

  it("quotes an empty reply when no comment is at the reply's time, so the brief never reads another comment", () => {
    vi.mocked(researcherBriefOf).mockReturnValue("BRIEF TEXT");

    spawnOf(
      {
        issue: 2300,
        owner: "corekraft-owner",
        comments: [
          { body: "maybe, check the flag", at: T1, login: "corekraft-owner" },
        ],
      },
      Date.parse(T2),
      BRIEF,
    );

    expect(researcherBriefOf).toHaveBeenCalledWith(2300, "", BRIEF);
  });

  it("carries no resume, since a spawn on a decision that is not paused has none to lift", () => {
    vi.mocked(authoredByOwner).mockReturnValue(true);

    const spawn = spawnOf(
      {
        issue: 2300,
        owner: "corekraft-owner",
        comments: [
          { body: "maybe, check the flag", at: T1, login: "corekraft-owner" },
        ],
      },
      Date.parse(T1),
      BRIEF,
    );

    expect(spawn).not.toHaveProperty("resume");
  });
});

describe("spawnOf quotes only a reply the owner login wrote", () => {
  it("quotes an empty reply when another login wrote the comment at the reply's time", () => {
    vi.mocked(authoredByOwner).mockReturnValue(false);
    vi.mocked(researcherBriefOf).mockReturnValue("BRIEF TEXT");

    spawnOf(
      {
        issue: 2300,
        owner: "corekraft-owner",
        comments: [
          { body: "maybe, check the flag", at: T2, login: "another-account" },
        ],
      },
      Date.parse(T2),
      BRIEF,
    );

    expect(researcherBriefOf).toHaveBeenCalledWith(2300, "", BRIEF);
  });
});
