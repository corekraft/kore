import { describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import { arrange } from "./precheck-app-flag-refusals-arrange-support.js";
import {
  NONPROD_FORMS,
  REPO,
  ROOT,
} from "./precheck-app-flag-refusals-support.js";
import { precheck } from "./precheck.js";
import { fakeDeps } from "./precheck-support.js";

vi.mock("./live-run.js", () => ({
  attachLiveRun: async (...[, , , report]: unknown[]) => report,
}));
vi.mock("./checks.js");
vi.mock("./declaration.js");
vi.mock("./overlay-edit-sources.js", () => ({
  overlayEditGatesOf: vi.fn(async () => ({})),
}));
vi.mock("./release-evidence.js");
vi.mock("./pr-read.js");
vi.mock("./precheck-checks.js");

const context = (): CommandContext => ({
  json: false,
  options: {},
  deps: fakeDeps({ run: vi.fn<Runner["run"]>() }),
});

const run = () =>
  precheck(context(), ROOT, REPO, 42, ["reviewer-bot"], {
    appFlagRefusals: "enforce",
  });

describe("precheck in enforce refuses each nonprod refusal form and names its reason", () => {
  it.each(NONPROD_FORMS)(
    "refuses the %s form with its reason",
    async (_form, scenario, reason) => {
      const [tree, files] = scenario();
      arrange(tree, files);
      const report = await run();
      expect(report.patternMatches).toBe(false);
      expect(report.patternMismatch).toContain(reason);
    },
  );

  it.each(NONPROD_FORMS)(
    "lists no audit item for the %s form it refuses",
    async (_form, scenario) => {
      const [tree, files] = scenario();
      arrange(tree, files);
      const report = await run();
      expect(report.audits?.map((a) => a.item) ?? []).toEqual([]);
    },
  );
});
