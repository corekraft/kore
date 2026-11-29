import { describe, expect, it, vi } from "vitest";
import * as barrel from "./index.js";
import * as decision from "./decision.js";
import * as classify from "./classify.js";
import * as flag from "./flag.js";
import * as reserved from "./reserved.js";
import * as issueBlocks from "./issue-blocks.js";
import * as issueBlocksWrite from "./issue-blocks-write.js";
import * as brief from "./brief.js";
import * as twoWayDigest from "./two-way-digest-render.js";
import * as inboxRender from "./inbox-render.js";
import * as twoWayCheck from "./two-way-check.js";
import * as defaultRule from "./default-rule.js";

vi.mock("./decision.js", () => ({
  CATEGORY_NAME: /^x$/,
  DECISION_FLAG: "decision-advisor",
  DecisionError: class DecisionError extends Error {},
  makeDecision: vi.fn(),
}));
vi.mock("./flag.js", () => ({ decisionFlagOn: vi.fn() }));
vi.mock("./reserved.js", () => ({
  RESERVED_CATEGORIES: [],
  reservedCategory: vi.fn(),
}));
vi.mock("./classify.js", () => ({
  classify: vi.fn(),
}));

describe("the decision barrel", () => {
  it("exposes the domain's public names, and no file's internals", () => {
    expect(Object.keys(barrel).sort()).toEqual([
      "ASK_LABEL",
      "BRIEF_LABEL",
      "DECISION_FLAG",
      "DEFAULT_PERIOD_HOURS",
      "DIGEST_LINE_CAP",
      "DecisionError",
      "RESERVED_CATEGORIES",
      "askOwner",
      "briefDigest",
      "checkRoute",
      "classify",
      "decideDefault",
      "decisionFlagOn",
      "makeDecision",
      "openOwnerQuestions",
      "parseBrief",
      "parseVerdict",
      "parseWriterMarker",
      "postBrief",
      "renderBrief",
      "renderInbox",
      "renderTwoWayDigest",
      "renderVerdict",
      "renderWriterMarker",
      "reservedCategory",
      "spliceBlocks",
      "writeIssueBlocks",
    ]);
  });

  it("re-exports each unit's own names, not copies", () => {
    expect(barrel.makeDecision).toBe(decision.makeDecision);
    expect(barrel.DecisionError).toBe(decision.DecisionError);
    expect(barrel.decisionFlagOn).toBe(flag.decisionFlagOn);
    expect(barrel.reservedCategory).toBe(reserved.reservedCategory);
    expect(barrel.RESERVED_CATEGORIES).toBe(reserved.RESERVED_CATEGORIES);
    expect(barrel.classify).toBe(classify.classify);
    expect(barrel.spliceBlocks).toBe(issueBlocks.spliceBlocks);
    expect(barrel.writeIssueBlocks).toBe(issueBlocksWrite.writeIssueBlocks);
    expect(barrel.parseBrief).toBe(brief.parseBrief);
    expect(barrel.renderTwoWayDigest).toBe(twoWayDigest.renderTwoWayDigest);
    expect(barrel.DIGEST_LINE_CAP).toBe(twoWayDigest.DIGEST_LINE_CAP);
    expect(barrel.renderInbox).toBe(inboxRender.renderInbox);
    expect(barrel.checkRoute).toBe(twoWayCheck.checkRoute);
    expect(barrel.decideDefault).toBe(defaultRule.decideDefault);
    expect(barrel.DEFAULT_PERIOD_HOURS).toBe(defaultRule.DEFAULT_PERIOD_HOURS);
  });
});
