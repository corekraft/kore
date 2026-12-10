import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import type { PrView } from "./checks.js";
import { parseDiff } from "./diff.js";
import { lightPrinciplesOf } from "./light-principles.js";
import { lightReview } from "./light-review.js";
import { lightFields, lightPathOn } from "./precheck-light.js";
import { declarationOf } from "./precheck-pattern.js";
import { fakeDeps } from "./precheck-support.js";
import { readDiff } from "./pr-read.js";

vi.mock("./diff.js");
vi.mock("./light-review.js");
vi.mock("./precheck-light.js");
vi.mock("./precheck-pattern.js");
vi.mock("./pr-read.js");

const VIEW = { body: "Safety pattern: no-behaviour-change" } as PrView;
const context = {
  json: false,
  options: {},
  deps: fakeDeps({ run: vi.fn<Runner["run"]>() }),
};
const DECLARED = {
  ok: true as const,
  pattern: "no-behaviour-change" as const,
  idea: undefined,
  expandStep: undefined,
};

const lightOf = () => lightPrinciplesOf(context, "/repo", "o/r", 42, VIEW);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(lightPathOn).mockResolvedValue(true);
  vi.mocked(declarationOf).mockResolvedValue(DECLARED);
  vi.mocked(readDiff).mockResolvedValue({ text: "diff", local: false });
  vi.mocked(parseDiff).mockReturnValue([]);
  vi.mocked(lightReview).mockReturnValue({ result: "pass" });
});

describe("lightPrinciplesOf gives a light pull request its light review", () => {
  it("returns the light review of a pull request that is light", async () => {
    vi.mocked(lightFields).mockResolvedValue({ light: true });
    expect(await lightOf()).toEqual({ result: "pass" });
    expect(lightReview).toHaveBeenCalledWith(VIEW);
  });

  it("returns nothing for a pull request that is not light, so its full review check stands", async () => {
    vi.mocked(lightFields).mockResolvedValue({
      light: false,
      lightReasons: ["The `light-path` flag is off."],
    });
    expect(await lightOf()).toBeUndefined();
    expect(lightReview).not.toHaveBeenCalled();
  });

  it("reads neither the declaration nor the diff while light-path is off", async () => {
    vi.mocked(lightPathOn).mockResolvedValue(false);
    expect(await lightOf()).toBeUndefined();
    expect(declarationOf).not.toHaveBeenCalled();
    expect(readDiff).not.toHaveBeenCalled();
  });

  it("reads no diff for a pull request whose declaration is invalid", async () => {
    vi.mocked(declarationOf).mockResolvedValue({
      ok: false,
      reason: "The PR declares no safety pattern.",
    });
    expect(await lightOf()).toBeUndefined();
    expect(readDiff).not.toHaveBeenCalled();
  });
});
