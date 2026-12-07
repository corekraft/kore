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
import * as defaultFlag from "./default-flag.js";
import * as scheduleFlag from "./schedule-flag.js";
import * as defaultRun from "./default.js";
import * as twoWayFlag from "./two-way-flag.js";
import * as researchFirstFlag from "./research-first-flag.js";
import * as briefDedupeFlag from "./brief-dedupe-flag.js";
import * as verdictRounds from "./verdict-rounds.js";
import * as supersedesFlag from "./supersedes-flag.js";
import * as ownerStop from "./owner-stop.js";
import * as freeTextReadbackFlag from "./free-text-readback-flag.js";
import * as twoWayRoute from "./two-way-route.js";
import * as verdictRouteRecord from "./verdict-route-record.js";
import * as answer from "./answer.js";
import * as answerApply from "./answer-apply.js";
import * as answerLabels from "./answer-labels.js";
import * as answerReject from "./answer-reject.js";
import * as answerRoute from "./answer-route.js";
import * as approveAll from "./approve-all.js";
import * as pageContent from "./page-content.js";
import * as pagePublish from "./page-publish.js";
import * as pageRender from "./page-render.js";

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
vi.mock("./answer.js", () => ({
  ANSWER_COMMAND: "ANSWER_COMMAND",
  decideAnswer: vi.fn(),
}));
vi.mock("./answer-apply.js", () => ({ applyAnswer: vi.fn() }));
vi.mock("./answer-hold.js", () => ({}));
vi.mock("./answer-labels.js", () => ({
  ONE_WAY_WAIT_LABEL: "ONE_WAY_WAIT_LABEL",
  PAUSED_DECISION_LABEL: "PAUSED_DECISION_LABEL",
}));
vi.mock("./answer-reading.js", () => ({}));
vi.mock("./answer-reject.js", () => ({
  READY_LABEL: "READY_LABEL",
  TRIAGE_LABEL: "TRIAGE_LABEL",
}));
vi.mock("./answer-researcher.js", () => ({}));
vi.mock("./answer-route.js", () => ({ twoWayOf: vi.fn() }));
vi.mock("./approve-all.js", () => ({
  approveAllsOf: vi.fn(),
  bodyAt: vi.fn(),
  targetsOf: vi.fn(),
}));
vi.mock("./ask.js", () => ({}));
vi.mock("./ask-outside.js", () => ({}));
vi.mock("./brief.js", () => ({ parseBrief: vi.fn() }));
vi.mock("./brief-dedupe-flag.js", () => ({
  decisionBriefDedupeOn: vi.fn(),
}));
vi.mock("./charter-matcher-flag.js", () => ({}));
vi.mock("./default.js", () => ({ defaultDecisions: vi.fn() }));
vi.mock("./default-comment.js", () => ({}));
vi.mock("./default-flag.js", () => ({ decisionDefaultOn: vi.fn() }));
vi.mock("./default-rule.js", () => ({
  DEFAULT_PERIOD_HOURS: 24,
  decideDefault: vi.fn(),
}));
vi.mock("./free-text-readback-flag.js", () => ({
  decisionFreeTextReadbackOn: vi.fn(),
}));
vi.mock("./inbox.js", () => ({}));
vi.mock("./inbox-counter-flag.js", () => ({}));
vi.mock("./inbox-digest.js", () => ({}));
vi.mock("./inbox-recheck.js", () => ({}));
vi.mock("./inbox-recheck-flag.js", () => ({}));
vi.mock("./inbox-render.js", () => ({ renderInbox: vi.fn() }));
vi.mock("./inbox-route.js", () => ({}));
vi.mock("./issue-blocks.js", () => ({ spliceBlocks: vi.fn() }));
vi.mock("./issue-blocks-write.js", () => ({ writeIssueBlocks: vi.fn() }));
vi.mock("./llm-size-release-flag.js", () => ({}));
vi.mock("../marker-author/index.js", () => ({}));
vi.mock("./markers.js", () => ({}));
vi.mock("./matched-text.js", () => ({}));
vi.mock("./matcher.js", () => ({}));
vi.mock("./owner-queue.js", () => ({}));
vi.mock("./owner-stop.js", () => ({
  loopOwnerStopOn: vi.fn(),
  standingHoldOf: vi.fn(),
}));
vi.mock("./page-content.js", () => ({ parsePage: vi.fn() }));
vi.mock("./page-publish.js", () => ({
  PAGES_BRANCH: "PAGES_BRANCH",
  publishPage: vi.fn(),
}));
vi.mock("./page-render.js", () => ({ renderPage: vi.fn() }));
vi.mock("./post.js", () => ({}));
vi.mock("./post-brief.js", () => ({}));
vi.mock("./post-dedupe.js", () => ({}));
vi.mock("./research-first-flag.js", () => ({
  decisionResearchFirstOn: vi.fn(),
}));
vi.mock("./schedule-flag.js", () => ({
  decisionScheduleOn: vi.fn(),
  SCHEDULE_FLAG: "SCHEDULE_FLAG",
}));
vi.mock("./supersedes-flag.js", () => ({
  decisionSupersedesOn: vi.fn(),
}));
vi.mock("./two-way-check.js", () => ({ checkRoute: vi.fn() }));
vi.mock("./two-way-digest.js", () => ({}));
vi.mock("./two-way-digest-render.js", () => ({
  DIGEST_LINE_CAP: 8,
  renderTwoWayDigest: vi.fn(),
}));
vi.mock("./two-way-flag.js", () => ({ decisionTwoWayCheckOn: vi.fn() }));
vi.mock("./two-way-route.js", () => ({ decisionRoute: vi.fn() }));
vi.mock("./unreadable-verdict-flag.js", () => ({}));
vi.mock("./verdict-carry.js", () => ({}));
vi.mock("./verdict-input.js", () => ({}));
vi.mock("./verdict-ports.js", () => ({}));
vi.mock("./verdict-rounds.js", () => ({ refuseThirdRound: vi.fn() }));
vi.mock("./verdict-route-record.js", () => ({
  recordVerdictRoute: vi.fn(),
}));

const PUBLIC_NAMES = [
  "ANSWER_COMMAND",
  "ASK_LABEL",
  "ASK_OUTSIDE_FLAG",
  "BRIEF_LABEL",
  "CHARTER_MATCHER_FLAG",
  "DECISION_FLAG",
  "DEFAULT_FLAG",
  "DEFAULT_PERIOD_HOURS",
  "DIGEST_BLOCK",
  "DIGEST_LINE_CAP",
  "DecisionError",
  "INBOX_BLOCK",
  "ONE_WAY_WAIT_LABEL",
  "OWNER_STOP_FLAG",
  "PAGES_BRANCH",
  "PAUSED_DECISION_LABEL",
  "PageError",
  "READING_COMMAND",
  "READY_LABEL",
  "RESERVED_CATEGORIES",
  "SCHEDULE_FLAG",
  "TRIAGE_LABEL",
  "UNREADABLE_VERDICT_FLAG",
  "applyAnswer",
  "approveAllsOf",
  "approvedInputOf",
  "askOutsideProductOn",
  "askOwner",
  "bodyAt",
  "briefDigest",
  "carriedRound",
  "checkRoute",
  "classify",
  "decideAnswer",
  "decideDefault",
  "decisionBriefDedupeOn",
  "decisionCharterMatcherOn",
  "decisionDefaultOn",
  "decisionDoubtToAdvisorOn",
  "decisionFlagOn",
  "decisionFreeTextReadbackOn",
  "decisionInboxCounterOn",
  "decisionInboxRecheckOn",
  "decisionLlmSizeReleaseOn",
  "decisionNoDefaultAdvisorOn",
  "decisionResearchFirstOn",
  "decisionRoute",
  "decisionScheduleOn",
  "decisionSupersedesOn",
  "decisionTwoWayCheckOn",
  "decisionUnreadableVerdictOn",
  "defaultDecisions",
  "editPageOf",
  "heldLines",
  "inboxItemOf",
  "isRejectNotice",
  "listedDecisionsOf",
  "loopOwnerStopOn",
  "makeDecision",
  "markerAuthorsOn",
  "matchedBy",
  "matchedText",
  "openOwnerQuestions",
  "ownerApproved",
  "parseBrief",
  "parsePage",
  "parseVerdict",
  "parseVerdictInput",
  "parseWriterMarker",
  "postBrief",
  "postReading",
  "postVerdict",
  "publishPage",
  "recordVerdictRoute",
  "refuseThirdRound",
  "renderBrief",
  "renderInbox",
  "renderPage",
  "renderTwoWayDigest",
  "renderVerdict",
  "renderWriterMarker",
  "repliedSince",
  "reservedCategory",
  "runDecisionInbox",
  "spliceBlocks",
  "standingHoldOf",
  "targetsOf",
  "twoWayDigestFalls",
  "twoWayDigestItems",
  "twoWayOf",
  "unreadableVerdicts",
  "writeIssueBlocks",
];

describe("the decision barrel", () => {
  it("exposes the domain's public names, and no file's internals", () => {
    expect(Object.keys(barrel).sort()).toEqual(PUBLIC_NAMES);
  });
});

describe("the decision barrel's re-exports", () => {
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
    expect(barrel.decisionRoute).toBe(twoWayRoute.decisionRoute);
    expect(barrel.decisionTwoWayCheckOn).toBe(twoWayFlag.decisionTwoWayCheckOn);
    expect(barrel.decisionResearchFirstOn).toBe(
      researchFirstFlag.decisionResearchFirstOn,
    );
    expect(barrel.refuseThirdRound).toBe(verdictRounds.refuseThirdRound);
    expect(barrel.decisionBriefDedupeOn).toBe(
      briefDedupeFlag.decisionBriefDedupeOn,
    );
    expect(barrel.decisionSupersedesOn).toBe(
      supersedesFlag.decisionSupersedesOn,
    );
    expect(barrel.loopOwnerStopOn).toBe(ownerStop.loopOwnerStopOn);
    expect(barrel.standingHoldOf).toBe(ownerStop.standingHoldOf);
    expect(barrel.decisionFreeTextReadbackOn).toBe(
      freeTextReadbackFlag.decisionFreeTextReadbackOn,
    );
    expect(barrel.decisionDefaultOn).toBe(defaultFlag.decisionDefaultOn);
    expect(barrel.decisionScheduleOn).toBe(scheduleFlag.decisionScheduleOn);
    expect(barrel.SCHEDULE_FLAG).toBe(scheduleFlag.SCHEDULE_FLAG);
    expect(barrel.defaultDecisions).toBe(defaultRun.defaultDecisions);
    expect(barrel.recordVerdictRoute).toBe(
      verdictRouteRecord.recordVerdictRoute,
    );
    expect(barrel.DEFAULT_PERIOD_HOURS).toBe(defaultRule.DEFAULT_PERIOD_HOURS);
    expect(barrel.decideAnswer).toBe(answer.decideAnswer);
    expect(barrel.applyAnswer).toBe(answerApply.applyAnswer);
    expect(barrel.twoWayOf).toBe(answerRoute.twoWayOf);
    expect(barrel.ANSWER_COMMAND).toBe(answer.ANSWER_COMMAND);
    expect(barrel.ONE_WAY_WAIT_LABEL).toBe(answerLabels.ONE_WAY_WAIT_LABEL);
    expect(barrel.PAUSED_DECISION_LABEL).toBe(
      answerLabels.PAUSED_DECISION_LABEL,
    );
    expect(barrel.TRIAGE_LABEL).toBe(answerReject.TRIAGE_LABEL);
    expect(barrel.READY_LABEL).toBe(answerReject.READY_LABEL);
    expect(barrel.approveAllsOf).toBe(approveAll.approveAllsOf);
    expect(barrel.bodyAt).toBe(approveAll.bodyAt);
    expect(barrel.targetsOf).toBe(approveAll.targetsOf);
    expect(barrel.parsePage).toBe(pageContent.parsePage);
    expect(barrel.publishPage).toBe(pagePublish.publishPage);
    expect(barrel.PAGES_BRANCH).toBe(pagePublish.PAGES_BRANCH);
    expect(barrel.renderPage).toBe(pageRender.renderPage);
  });
});
