// The owner's reply to the ranking item, read into the ranking file: which comment is the reply, what an approve or a value line sets, and the text the file is written as. The decision reply classifier and the tagged-comment check are mocked with explicit fakes, and the schema check is mocked too (ADR 0098); only the ranking record's own steps run here.
// Docs: infra/plans/18-product-lanes.md

import { beforeEach, describe, expect, it, vi } from "vitest";
import { classifyDecisionReply, isTaggedComment } from "../ledger/index.js";
import { parseRanking, type Ranking } from "./ranking.js";
import {
  RankingRecordError,
  applyReply,
  findRankingItem,
  isRefusalComment,
  ownerReplyTo,
  rankingText,
  refusalBodyOf,
  refusalMarkerOf,
  type RecordedComment,
} from "./ranking-record.js";
import { RANKING_ITEM_MARKER } from "./ranking-ask.js";

vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  classifyDecisionReply: vi.fn(),
  isTaggedComment: vi.fn(),
}));
vi.mock("./ranking.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ranking.js")>()),
  parseRanking: vi.fn(),
}));

const OWNER = "junners";

/** The fake of the tagged-comment check: a sender line or an hc tag. */
const tagged = (body: string) =>
  body.startsWith("sender: ") || body.startsWith('<hc from="');

/** The fake of the reply classifier, shaped as the decision reply's kinds. */
function classify(body: string) {
  if (tagged(body) || body.trim() === "") {
    return undefined;
  }
  const text = body.trim();
  if (text.endsWith("?")) {
    return { kind: "question" as const };
  }
  if (/^approve$/i.test(text)) {
    return { kind: "approve" as const };
  }
  if (/^approve all$/i.test(text)) {
    return { kind: "approve-all" as const, at: "" };
  }
  if (/^reject$/i.test(text)) {
    return { kind: "reject" as const };
  }
  return { kind: "free-text" as const };
}

/** The message of the error that `act` throws; a value that is not an Error is rethrown, and a call that does not throw fails. */
function messageOf(act: () => unknown): string {
  try {
    act();
  } catch (error) {
    if (error instanceof Error) {
      return error.message;
    }
    throw error;
  }
  throw new Error("expected the call to throw a refusal");
}

const RANKING: Ranking = {
  products: new Map([
    ["Rebuild the box", { value: 8, timeCriticality: "normal" }],
    ["Signals", { value: 3, timeCriticality: "urgent" }],
  ]),
  capabilities: new Map([
    ["Alert routing", { value: 5, timeCriticality: "normal" }],
  ]),
};

const comment = (id: number, body: string, login = OWNER): RecordedComment => ({
  id,
  login,
  body,
});

const ITEM = comment(
  10,
  `sender: writer x (plan ranking-ask)\n${RANKING_ITEM_MARKER}\nthe item`,
  "junners-bot",
);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(classifyDecisionReply).mockImplementation((body: string) =>
    classify(body),
  );
  vi.mocked(isTaggedComment).mockImplementation((body: string) => tagged(body));
  vi.mocked(parseRanking).mockImplementation(() => RANKING);
});

describe("findRankingItem: the one item the ask posted", () => {
  it("finds no item when none carries the marker, so there is no reply to read", () => {
    expect(
      findRankingItem([comment(3, "an unrelated comment")]),
    ).toBeUndefined();
  });

  it("refuses more than one item, since a reply cannot be tied to which one the owner read", () => {
    const twice = [ITEM, comment(11, ITEM.body)];
    expect(() => findRankingItem(twice)).toThrow(RankingRecordError);
    expect(() => findRankingItem(twice)).toThrow(/2 comments/);
  });

  it("finds the item by its marker", () => {
    expect(findRankingItem([comment(3, "other"), ITEM])).toBe(ITEM);
  });
});

describe("ownerReplyTo: only the owner's untagged reply after the item counts", () => {
  it("is silence when nothing follows the item", () => {
    expect(ownerReplyTo(ITEM, [ITEM], OWNER)).toBeUndefined();
  });

  it("ignores a tagged reply, an agent's reply, and a reply from another login", () => {
    const comments = [
      ITEM,
      comment(12, "sender: writer x (review post)\napprove"),
      comment(13, '<hc from="writer x">approve</hc>'),
      comment(14, "approve", "someone-else"),
    ];
    expect(ownerReplyTo(ITEM, comments, OWNER)).toBeUndefined();
  });

  it("takes the owner's untagged reply", () => {
    const reply = comment(15, "approve");
    expect(ownerReplyTo(ITEM, [ITEM, reply], OWNER)).toBe(reply);
  });

  it("takes the newest untagged owner reply before the next tagged comment", () => {
    const first = comment(15, "what does urgent mean?");
    const second = comment(16, "approve");
    expect(ownerReplyTo(ITEM, [ITEM, first, second], OWNER)).toBe(second);
  });

  it("stops at the next tagged comment, so a reply after another item is not read as this one", () => {
    const answer = comment(15, "approve");
    const later = comment(16, "sender: writer y (decide post)\nanother item");
    const afterLater = comment(17, "approve");
    expect(ownerReplyTo(ITEM, [ITEM, answer, later, afterLater], OWNER)).toBe(
      answer,
    );
  });

  it("ignores comments posted before the item", () => {
    const before = comment(5, "approve");
    expect(ownerReplyTo(ITEM, [before, ITEM], OWNER)).toBeUndefined();
  });
});

describe("applyReply: approve and value lines", () => {
  it("accepts the pre-filled values unchanged on approve", () => {
    expect(applyReply("approve", RANKING)).toBe(RANKING);
  });

  it("sets the named product's value and time-criticality, keeping the rest", () => {
    const ranking = applyReply(
      "- Rebuild the box: value 13, urgent\n",
      RANKING,
    );
    expect(ranking.products.get("Rebuild the box")).toEqual({
      value: 13,
      timeCriticality: "urgent",
    });
    expect(ranking.products.get("Signals")).toEqual({
      value: 3,
      timeCriticality: "urgent",
    });
    expect(ranking.capabilities.get("Alert routing")).toEqual({
      value: 5,
      timeCriticality: "normal",
    });
  });

  it("sets a capability named on the item, without the optional dash", () => {
    const ranking = applyReply("Alert routing: value 2, normal", RANKING);
    expect(ranking.capabilities.get("Alert routing")).toEqual({
      value: 2,
      timeCriticality: "normal",
    });
  });

  it("does not change the ranking it was given", () => {
    applyReply("- Signals: value 1, normal", RANKING);
    expect(RANKING.products.get("Signals")).toEqual({
      value: 3,
      timeCriticality: "urgent",
    });
  });
});

describe("applyReply: refusals name each problem and set nothing", () => {
  it("refuses a value that is not one of the ranking's values, naming the fix, and sets nothing", () => {
    expect(() => applyReply("- Signals: value 4, urgent", RANKING)).toThrow(
      /Signals has value 4; use one of 1, 2, 3, 5, 8, 13/,
    );
  });

  it("refuses a time-criticality that is neither normal nor urgent", () => {
    expect(() => applyReply("- Signals: value 3, soon", RANKING)).toThrow(
      /is not a value line/,
    );
  });

  it("refuses a name that is not on the ranking item", () => {
    expect(() =>
      applyReply("- Unknown thing: value 3, normal", RANKING),
    ).toThrow(/Unknown thing is not on the ranking item/);
  });

  it("refuses a name given twice", () => {
    expect(() =>
      applyReply(
        "- Signals: value 3, normal\n- Signals: value 5, normal",
        RANKING,
      ),
    ).toThrow(/Signals is set twice/);
  });

  it("refuses approve with other words, never a silent approval", () => {
    expect(() => applyReply("approve, but check the flag", RANKING)).toThrow(
      /not a value line/,
    );
  });

  it("names every problem at once", () => {
    const act = () =>
      applyReply(
        "- Signals: value 4, urgent\n- Nope: value 3, normal",
        RANKING,
      );
    expect(act).toThrow(RankingRecordError);
    const message = messageOf(act);
    expect(message).toMatch(/Signals has value 4/);
    expect(message).toMatch(/Nope is not on the ranking item/);
    expect(message).toMatch(/nothing was written/);
  });

  it.each([
    ["a question", "is this right?", "question"],
    ["reject", "reject", "reject"],
    ["approve all", "approve all", "approve all"],
  ])("refuses %s as an answer, nothing set", (_label, body, kind) => {
    expect(() => applyReply(body, RANKING)).toThrow(RankingRecordError);
    expect(() => applyReply(body, RANKING)).toThrow(new RegExp(kind));
  });
});

describe("rankingText: the file, through the schema check", () => {
  it("writes the ranking as JSON-compatible YAML and checks it through the schema", () => {
    const text = rankingText(RANKING);
    expect(JSON.parse(text)).toEqual({
      products: {
        "Rebuild the box": { value: 8, timeCriticality: "normal" },
        Signals: { value: 3, timeCriticality: "urgent" },
      },
      capabilities: {
        "Alert routing": { value: 5, timeCriticality: "normal" },
      },
    });
    expect(parseRanking).toHaveBeenCalledWith(text, expect.any(String));
  });

  it("refuses a ranking the schema rejects, and nothing is returned to write", () => {
    vi.mocked(parseRanking).mockImplementationOnce(() => {
      throw new Error("ranking docs/domains/ranking.yaml is not usable");
    });
    expect(() => rankingText(RANKING)).toThrow(/not usable/);
  });
});

describe("ownerReplyTo reads past this command's own refusals", () => {
  it("reads the owner's corrected reply that follows a refusal comment", () => {
    const refusal = comment(
      16,
      `sender: the main session (plan ranking-record)\n${refusalMarkerOf(15)}\nrefused`,
      "junners-bot",
    );
    const corrected = comment(17, "approve");
    const comments = [
      ITEM,
      comment(15, "- Signals: value 4, urgent"),
      refusal,
      corrected,
    ];
    expect(ownerReplyTo(ITEM, comments, OWNER)).toBe(corrected);
  });

  it("still stops at a tagged comment that is not a refusal of this command", () => {
    const answer = comment(15, "approve");
    const other = comment(16, "sender: writer y (decide post)\nanother item");
    expect(
      ownerReplyTo(ITEM, [ITEM, answer, other, comment(17, "approve")], OWNER),
    ).toBe(answer);
  });
});

describe("the refusal comment: one per reply, keyed on the reply's id", () => {
  it("keys the marker on the reply's comment id", () => {
    expect(refusalMarkerOf(15)).toBe("<!-- ranking-record:refusal:15 -->");
  });

  it("recognises a refusal comment by its marker, and no other comment", () => {
    expect(isRefusalComment(`${refusalMarkerOf(15)}\nrefused`)).toBe(true);
    expect(isRefusalComment("the owner's own reply")).toBe(false);
    expect(isRefusalComment(`${RANKING_ITEM_MARKER}\nthe item`)).toBe(false);
  });

  it("quotes each line of the owner's reply, names each problem, and says nothing was written", () => {
    const reply = comment(
      15,
      "- Signals: value 4, urgent\n- Nope: value 3, normal",
    );
    const body = refusalBodyOf(
      reply,
      "the reply sets no ranking; nothing was written:\n- Signals has value 4; use one of 1, 2, 3, 5, 8, 13",
    );
    expect(body.startsWith(refusalMarkerOf(15))).toBe(true);
    expect(body).toMatch(/^> - Signals: value 4, urgent$/m);
    expect(body).toMatch(/^> - Nope: value 3, normal$/m);
    expect(body).toMatch(/Signals has value 4; use one of 1, 2, 3, 5, 8, 13/);
    expect(body).toMatch(/nothing was written/);
    expect(body).not.toMatch(RANKING_ITEM_MARKER);
  });
});
