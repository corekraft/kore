import { describe, expect, it, vi } from "vitest";
import { judgeRange as sourceJudgeRange } from "./accept-rule.js";
import { JUDGE_APP, MAIN_BRANCH } from "./allowlist.js";
import { readCommitFacts as sourceReadCommitFacts } from "./history.js";
import * as hostUpdate from "./index.js";
import { HostUpdateReadError } from "./read-error.js";
import { readRolloutRelease as sourceReadRolloutRelease } from "./rollout-release.js";
import { readRolloutVerdict as sourceReadRolloutVerdict } from "./rollout-facts.js";
import { publicPathGetter as sourcePublicPathGetter } from "./public-path-getter.js";
import {
  readRolloutStopSwitch as sourceReadRolloutStopSwitch,
  readStopSwitch as sourceReadStopSwitch,
} from "./stop-switch.js";
import { runShadow as sourceRunShadow } from "./shadow.js";

vi.mock("./accept-rule.js", () => ({ judgeRange: vi.fn() }));
vi.mock("./shadow.js", () => ({ runShadow: vi.fn() }));
vi.mock("./allowlist.js", () => ({
  JUDGE_APP: "judge-app",
  MAIN_BRANCH: "main",
}));
vi.mock("./git-history.js", () => ({}));
vi.mock("./history.js", () => ({ readCommitFacts: vi.fn() }));
vi.mock("./public-path-getter.js", () => ({ publicPathGetter: vi.fn() }));
vi.mock("./rollout-facts.js", () => ({ readRolloutVerdict: vi.fn() }));
vi.mock("./rollout-release.js", () => ({ readRolloutRelease: vi.fn() }));
vi.mock("./stop-switch.js", () => ({
  readStopSwitch: vi.fn(),
  readRolloutStopSwitch: vi.fn(),
}));

describe("the host-update entry point", () => {
  it("exposes the range judge from the accept rule", () => {
    expect(hostUpdate.judgeRange).toBe(sourceJudgeRange);
  });

  it("exposes the commit reader from the history module", () => {
    expect(hostUpdate.readCommitFacts).toBe(sourceReadCommitFacts);
  });

  it("exposes the rollout verdict reader from the rollout facts module", () => {
    expect(hostUpdate.readRolloutVerdict).toBe(sourceReadRolloutVerdict);
  });

  it("exposes the rollout release reader from the rollout release module", () => {
    expect(hostUpdate.readRolloutRelease).toBe(sourceReadRolloutRelease);
  });

  it("exposes the rollout stop switch reader from the stop switch module", () => {
    expect(hostUpdate.readRolloutStopSwitch).toBe(sourceReadRolloutStopSwitch);
  });

  it("exposes the public path getter from its module", () => {
    expect(hostUpdate.publicPathGetter).toBe(sourcePublicPathGetter);
  });

  it("exposes the shadow run from the shadow module", () => {
    expect(hostUpdate.runShadow).toBe(sourceRunShadow);
  });

  it("exposes the stop switch reader from the stop switch module", () => {
    expect(hostUpdate.readStopSwitch).toBe(sourceReadStopSwitch);
  });

  it("exposes the judge app and main branch names from the allowlist", () => {
    expect(hostUpdate.JUDGE_APP).toBe(JUDGE_APP);
    expect(hostUpdate.MAIN_BRANCH).toBe(MAIN_BRANCH);
  });

  it("exposes the read error class", () => {
    expect(hostUpdate.HostUpdateReadError).toBe(HostUpdateReadError);
  });
});
