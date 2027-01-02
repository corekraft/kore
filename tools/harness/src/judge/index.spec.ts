import { expect, it, vi } from "vitest";
import * as authorCheckUnit from "./author-check.js";
import * as caller from "./caller.js";
import * as charterFlag from "./charter-flag.js";
import * as charterGather from "./charter-gather.js";
import * as checklist from "./checklist.js";
import * as checks from "./checks.js";
import * as closingAudit from "./closing-audit.js";
import * as declarationAudit from "./declaration-audit.js";
import * as declaration from "./declaration.js";
import * as diffSelect from "./diff-select.js";
import * as errors from "./errors.js";
import * as freshness from "./freshness.js";
import * as judge from "./index.js";
import * as hostnameValidate from "./hostname-claims-validate.js";
import * as integrationCheck from "./integration-check.js";
import * as precheck from "./precheck.js";
import * as precheckSummary from "./precheck-summary.js";
import * as prDiff from "./pr-diff.js";
import * as prRead from "./pr-read.js";
import * as prBody from "./pr-body.js";
import * as releaseGate from "./release-gate.js";
import * as releaseGather from "./release-gather.js";
import * as releaseOrigin from "./release-origin.js";
import * as releaseProof from "./release-proof.js";
import * as releaseProofFlag from "./release-proof-flag.js";
import * as reviewFindings from "./review-findings.js";
import * as reviewPost from "./review-post.js";
import * as reviewRun from "./review-run.js";
import * as reviewRules from "./review-rules.js";
import * as reviewVerdict from "./review-verdict.js";
import * as reviewers from "./reviewers.js";
import * as selfChange from "./self-change.js";
import * as selfChangeFlag from "./self-change-flag.js";
import * as sendBack from "./send-back.js";

vi.mock("./author-check.js");
vi.mock("./caller.js");
vi.mock("./charter-flag.js");
vi.mock("./charter-gather.js");
vi.mock("./checklist.js");
vi.mock("./checks.js");
vi.mock("./declaration.js");
vi.mock("./declaration-audit.js");
vi.mock("./freshness.js");
vi.mock("./diff-select.js");
vi.mock("./errors.js");
vi.mock("./precheck.js");
vi.mock("./precheck-summary.js");
vi.mock("./pr-diff.js");
vi.mock("./pr-read.js");
vi.mock("./pr-body.js");
vi.mock("./release-gate.js");
vi.mock("./release-gather.js");
vi.mock("./release-origin.js");
vi.mock("./release-proof-flag.js");
vi.mock("./release-proof.js");
vi.mock("./review-findings.js");
vi.mock("./review-post.js");
vi.mock("./review-run.js");
vi.mock("./review-verdict.js");
vi.mock("./reviewers.js");
vi.mock("./self-change.js");
vi.mock("./self-change-flag.js");
vi.mock("./send-back.js");

const EXPORTED: readonly string[] = [
  "ACTIVATION",
  "ACTIVATION_FLAG",
  "APP_FLAG_RULE",
  "BranchReview",
  "CHALLENGE_VERDICTS",
  "CI_JOB",
  "FULL_JOB",
  "FULL_WORKFLOW",
  "INTEGRATION_JOB",
  "JUDGE_DEFAULTS_PATH",
  "JUDGE_LABEL",
  "JUDGE_REPOSITORY",
  "JudgeError",
  "KORE_CLI",
  "LIGHT_PATH_FLAG",
  "LOOP_SELF_CHANGE_FLAG",
  "MAIN_RED_RULE",
  "MAX_REVIEW_RUNS",
  "MERGE_JOBS",
  "MERGE_STEP",
  "NONE",
  "PATTERNS",
  "PATTERN_NONE_FLAG",
  "QUEUE_FLAG",
  "QUEUE_REPOSITORIES",
  "RELEASE_BRANCH",
  "RELEASE_LABEL",
  "REPLAY_COMMAND",
  "REPLAY_WINDOW",
  "ReviewRun",
  "SAMPLE_LIMIT_PERCENT",
  "SAMPLE_MINIMUM",
  "SAMPLE_WINDOW_DAYS",
  "SCAN_JOB",
  "UPSTREAM_RULE",
  "VERDICT_CARRY_FLAG",
  "activationCheck",
  "activationGate",
  "activationOn",
  "activeReleaseRun",
  "apiFor",
  "appFlagRefusalModeOf",
  "applyChecklist",
  "approvalFor",
  "approvalText",
  "approvedAfter",
  "approvedHead",
  "auditDeclaration",
  "authorCheck",
  "authorMarker",
  "authoredOf",
  "bundledRuleSources",
  "carriedTrailOf",
  "carryOf",
  "challengeMarker",
  "challengedHeads",
  "changeWriters",
  "charterGuardOn",
  "classifyLightPath",
  "cliBuilt",
  "closingReferences",
  "closingReferencesIn",
  "commentRecordsOf",
  "diffStat",
  "findingsFrom",
  "fixOf",
  "frictionOf",
  "fullRunListArgs",
  "fullWorkflowPresent",
  "gateFor",
  "gatherAppChecks",
  "gatherChecks",
  "gatherReleaseFacts",
  "guardCharter",
  "harnessFreshness",
  "hasJudgeApproval",
  "hasSentBack",
  "headOutcomes",
  "hostnameClaims",
  "ignoredSendBackLine",
  "ignoredVerdictLine",
  "isLightPullRequest",
  "job",
  "judgeHostOf",
  "judgeProofPosted",
  "koreBuildRefusal",
  "lightHeadsOf",
  "lightPathOn",
  "lightSkipReason",
  "localFlagOn",
  "loopSelfChangeOn",
  "mainMergeCheck",
  "mainRedGate",
  "mergedResultGateOn",
  "modesFrom",
  "movedDeclaration",
  "nextCandidate",
  "noneReplayGate",
  "originRepoOf",
  "parseCandidates",
  "parseDeclaration",
  "parseLabels",
  "parsePrComments",
  "patternCheckOf",
  "patternNoneOn",
  "postReview",
  "precheck",
  "protectedPathEntry",
  "proveRelease",
  "readAuthors",
  "readChangeCommits",
  "readMainRed",
  "readPr",
  "readPrDiff",
  "readReleasePull",
  "readTrail",
  "recordSendBackEvent",
  "redSummaryOf",
  "releaseCheckGaps",
  "releaseContentProof",
  "releaseProofOn",
  "renderPrBody",
  "requireJudge",
  "requirePresentHead",
  "reviewBody",
  "reviewCheck",
  "reviewRunLine",
  "reviewerBrief",
  "reviewersFor",
  "ruleLabels",
  "runLightSample",
  "runNoneReplay",
  "runQueue",
  "selectDiff",
  "selfChangeCheck",
  "sendBackBody",
  "sendBackLabel",
  "sendBackLedgerOf",
  "sendBackStanding",
  "sentBackAt",
  "summary",
  "trailFromRecord",
  "trailOf",
  "trustOf",
  "trustedPrComments",
  "upstreamGateModeOf",
  "verdictHeads",
  "withLightReview",
  "withoutClosingWords",
];

it("the judge barrel exposes exactly the names its callers import", () => {
  expect(Object.keys(judge).sort()).toEqual(EXPORTED);
});

it("each export is the unit's own export, not a copy or a wrapper", () => {
  expect(judge.FULL_JOB).toBe(checks.FULL_JOB);
  expect(judge.FULL_WORKFLOW).toBe(checks.FULL_WORKFLOW);
  expect(judge.INTEGRATION_JOB).toBe(integrationCheck.INTEGRATION_JOB);
  expect(judge.authorCheck).toBe(authorCheckUnit.authorCheck);
  expect(judge.applyChecklist).toBe(checklist.applyChecklist);
  expect(judge.modesFrom).toBe(checklist.modesFrom);
  expect(judge.JudgeError).toBe(errors.JudgeError);
  expect(judge.PATTERNS).toBe(declaration.PATTERNS);
  expect(judge.parseDeclaration).toBe(declaration.parseDeclaration);
  expect(judge.auditDeclaration).toBe(declarationAudit.auditDeclaration);
  expect(judge.movedDeclaration).toBe(declarationAudit.movedDeclaration);
  expect(judge.harnessFreshness).toBe(freshness.harnessFreshness);
  expect(judge.reviewCheck).toBe(checks.reviewCheck);
  expect(judge.precheck).toBe(precheck.precheck);
  expect(judge.renderPrBody).toBe(prBody.renderPrBody);
  expect(judge.readPr).toBe(prRead.readPr);
  expect(judge.closingReferences).toBe(closingAudit.closingReferences);
  expect(judge.activeReleaseRun).toBe(releaseGather.activeReleaseRun);
  expect(judge.gatherReleaseFacts).toBe(releaseGather.gatherReleaseFacts);
  expect(judge.proveRelease).toBe(releaseProof.proveRelease);
  expect(judge.apiFor).toBe(prRead.apiFor);
  expect(judge.readReleasePull).toBe(releaseGate.readReleasePull);
  expect(judge.releaseCheckGaps).toBe(releaseGate.releaseCheckGaps);
  expect(judge.releaseContentProof).toBe(releaseGate.releaseContentProof);
  expect(judge.RELEASE_LABEL).toBe(releaseGate.RELEASE_LABEL);
  expect(judge.RELEASE_BRANCH).toBe(releaseOrigin.RELEASE_BRANCH);
  expect(judge.releaseProofOn).toBe(releaseProofFlag.releaseProofOn);
  expect(judge.requireJudge).toBe(caller.requireJudge);
  expect(judge.readPrDiff).toBe(prDiff.readPrDiff);
  expect(judge.summary).toBe(precheckSummary.summary);
  expect(judge.findingsFrom).toBe(reviewFindings.findingsFrom);
  expect(judge.postReview).toBe(reviewPost.postReview);
  expect(judge.requirePresentHead).toBe(reviewPost.requirePresentHead);
  expect(judge.ReviewRun).toBe(reviewRun.ReviewRun);
  expect(judge.reviewBody).toBe(reviewVerdict.reviewBody);
  expect(judge.ruleLabels).toBe(reviewRules.ruleLabels);
  expect(judge.hasSentBack).toBe(sendBack.hasSentBack);
  expect(judge.sendBackBody).toBe(sendBack.sendBackBody);
  expect(judge.reviewersFor).toBe(reviewers.reviewersFor);
  expect(judge.selectDiff).toBe(diffSelect.selectDiff);
  expect(judge.diffStat).toBe(diffSelect.diffStat);
  expect(judge.cliBuilt).toBe(hostnameValidate.cliBuilt);
  expect(judge.charterGuardOn).toBe(charterFlag.charterGuardOn);
  expect(judge.guardCharter).toBe(charterGather.guardCharter);
  expect(judge.KORE_CLI).toBe(hostnameValidate.KORE_CLI);
  expect(judge.CHALLENGE_VERDICTS).toBe(selfChange.CHALLENGE_VERDICTS);
  expect(judge.authorMarker).toBe(selfChange.authorMarker);
  expect(judge.readAuthors).toBe(selfChange.readAuthors);
  expect(judge.challengeMarker).toBe(selfChange.challengeMarker);
  expect(judge.selfChangeCheck).toBe(selfChange.selfChangeCheck);
  expect(judge.lightPathOn).toBe(selfChangeFlag.lightPathOn);
  expect(judge.localFlagOn).toBe(selfChangeFlag.localFlagOn);
  expect(judge.loopSelfChangeOn).toBe(selfChangeFlag.loopSelfChangeOn);
  expect(judge.LOOP_SELF_CHANGE_FLAG).toBe(
    selfChangeFlag.LOOP_SELF_CHANGE_FLAG,
  );
});
