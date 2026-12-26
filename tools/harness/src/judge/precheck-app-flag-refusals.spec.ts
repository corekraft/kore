import { describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import { fakeDeps } from "./precheck-support.js";
import { precheck } from "./precheck.js";
import { arrange } from "./precheck-app-flag-refusals-arrange-support.js";
import {
  APP,
  auditItem,
  baseTree,
  FLAG,
  LOCAL_OVERLAY,
  NONPROD_FORMS,
  OTHER,
  prodFlagPath,
  prodTurnOn,
  REPO,
  ROOT,
  type Tree,
  withProdOverlay,
  withTree,
} from "./precheck-app-flag-refusals-support.js";
import { add, del, file, withSides } from "./tooling.fixtures.js";
import type { ChangedFile } from "./diff.js";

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

const run = (mode: "audit" | "enforce") =>
  precheck(context(), ROOT, REPO, 42, ["reviewer-bot"], {
    appFlagRefusals: mode,
  });

async function mainVerdict(tree: Tree, files: ChangedFile[]) {
  arrange(
    { ...tree, [LOCAL_OVERLAY]: JSON.stringify({ features: {} }) },
    files,
  );
  return run("audit");
}

describe("precheck in audit lists each nonprod refusal form as its own audit item", () => {
  it.each(NONPROD_FORMS)(
    "lists the %s form as an audit item",
    async (form, scenario) => {
      const [tree, files] = scenario();
      arrange(tree, files);
      const audited = await run("audit");
      expect(audited.audits?.map((a) => a.item)).toContain(auditItem(form));
    },
  );
});

describe("precheck in audit keeps the verdict main gives for each nonprod refusal form", () => {
  it.each(NONPROD_FORMS)(
    "gives the %s form the verdict main gives today",
    async (_form, scenario) => {
      const [tree, files] = scenario();
      arrange(tree, files);
      const audited = await run("audit");
      const today = await mainVerdict(tree, files);
      expect(audited.patternMatches).toBe(today.patternMatches);
      expect(audited.patternMismatch).toBe(today.patternMismatch);
    },
  );
});

describe("precheck keeps the refusals that main gives today, in audit and in enforce", () => {
  it.each(["audit", "enforce"] as const)(
    "refuses a production app flag turn-on in %s, as main does",
    async (mode) => {
      arrange(baseTree(), [prodTurnOn()]);
      const report = await run(mode);
      expect(report.patternMatches).toBe(false);
      expect(report.patternMismatch).toContain(`${FLAG} in prod`);
    },
  );

  it.each(["audit", "enforce"] as const)(
    "refuses a turn-on that no app flag file declares in %s, as main does",
    async (mode) => {
      arrange(withTree({}), [
        file(`infra/environments/nonprod/flags/${APP}.json`, [
          [
            del(JSON.stringify({ flags: { [FLAG]: false } })),
            add(JSON.stringify({ flags: { [OTHER]: true } })),
          ],
        ]),
      ]);
      const report = await run(mode);
      expect(report.patternMatches).toBe(false);
      expect(report.patternMismatch).toContain("no file declares");
    },
  );

  it.each(["audit", "enforce"] as const)(
    "refuses an overlay edit that turns a flag on in production in %s, as main does",
    async (mode) => {
      const before = JSON.stringify({
        production: true,
        features: { [FLAG]: false },
      });
      const after = JSON.stringify({
        production: true,
        features: { [FLAG]: true },
      });
      arrange(withTree(withProdOverlay({ [FLAG]: false })), [
        withSides(
          file(`infra/environments/prod/environment.yaml`, [
            [del(before), add(after)],
          ]),
          before,
          after,
        ),
      ]);
      const report = await run(mode);
      expect(report.patternMatches).toBe(false);
      expect(report.patternMismatch).toContain("production environment");
    },
  );

  it.each(["audit", "enforce"] as const)(
    "refuses a production app flag file whose value is not true or false in %s, as main does",
    async (mode) => {
      const before = JSON.stringify({ flags: { [FLAG]: false } });
      const after = JSON.stringify({ flags: { [FLAG]: "yes" } });
      arrange(withTree(withProdOverlay({})), [
        withSides(
          file(prodFlagPath, [[del(before), add(after)]]),
          before,
          after,
        ),
      ]);
      const report = await run(mode);
      expect(report.patternMatches).toBe(false);
      expect(report.patternMismatch).toContain(prodFlagPath);
    },
  );
});
