import { describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import type { ChangedFile } from "./diff.js";
import type { Declaration } from "./declaration.js";
import { finishReport, type FinishRead } from "./precheck-finish.js";
import { withLiveRun } from "./live-run.js";
import type { Api } from "./manifest-source.js";
import { lightFields } from "./precheck-light.js";

vi.mock("./live-run.js");
vi.mock("./precheck-light.js");

const ROOT = "/repo";
const REPO = "corekraft/kore";
const RAW_DIFF = "diff --git a/a.ts b/a.ts\n";
const LINK = "https://github.com/corekraft/kore/pull/42#issuecomment-99";
const API = vi.fn<Api>();
const CONTEXT = { json: false, options: {} } as unknown as CommandContext;
const FILES: ChangedFile[] = [];
const DECLARATION: Extract<Declaration, { ok: true }> = {
  ok: true,
  pattern: "expand-contract",
  idea: "0196",
  expandStep: undefined,
  noFlag: "The change adds no flag.",
  liveRun: LINK,
};
const READ: FinishRead = {
  context: CONTEXT,
  root: ROOT,
  repo: REPO,
  api: API,
  declaration: DECLARATION,
  files: FILES,
  rawDiff: RAW_DIFF,
};
const REPORT = { pr: 42, head: "abc1234", ok: true, unverified: ["gating"] };
const LIGHT_OFF = {
  light: false,
  lightReasons: ["The `light-path` flag is off."],
};

describe("finishReport gives the live run check the report with its light fields", () => {
  it("gives the API, the repository, the declaration and the report with its light fields", async () => {
    vi.mocked(lightFields).mockResolvedValue(LIGHT_OFF);
    vi.mocked(withLiveRun).mockImplementation(
      async (_api, _repo, _declaration, report) => report,
    );
    await finishReport(READ, REPORT);
    expect(withLiveRun).toHaveBeenCalledWith(API, REPO, DECLARATION, {
      ...REPORT,
      ...LIGHT_OFF,
    });
  });

  it("reads the light fields from the context, the declaration, the files and the diff", async () => {
    vi.mocked(lightFields).mockResolvedValue(LIGHT_OFF);
    vi.mocked(withLiveRun).mockImplementation(
      async (_api, _repo, _declaration, report) => report,
    );
    await finishReport(READ, REPORT);
    expect(lightFields).toHaveBeenCalledWith(
      CONTEXT,
      ROOT,
      DECLARATION,
      FILES,
      RAW_DIFF,
    );
  });

  it("resolves to the report the live run check returns, so a failed live run is not ok", async () => {
    vi.mocked(lightFields).mockResolvedValue(LIGHT_OFF);
    const failed = {
      ...REPORT,
      ok: false,
      liveRun: { result: "fail" as const, detail: "no live run comment" },
    };
    vi.mocked(withLiveRun).mockResolvedValue(failed);
    expect(await finishReport(READ, REPORT)).toBe(failed);
  });
});
