import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { view } from "./checks-support.js";
import { parseDiff } from "./diff.js";
import { parseDeclaration } from "./declaration.js";
import { isLightPullRequest } from "./light-pull-request.js";
import { lightFields } from "./precheck-light.js";
import { readDiff } from "./pr-read.js";

vi.mock("./declaration.js");
vi.mock("./diff.js");
vi.mock("./precheck-light.js");
vi.mock("./pr-read.js");

const context = {} as CommandContext;
const PR = view({ body: "Pattern: feature-flagged" });

beforeEach(() => {
  vi.mocked(parseDeclaration).mockReturnValue({
    ok: true,
    pattern: "feature-flagged",
    idea: undefined,
    expandStep: undefined,
  });
  vi.mocked(readDiff).mockResolvedValue({ text: "diff", local: true });
  vi.mocked(parseDiff).mockReturnValue([]);
  vi.mocked(lightFields).mockResolvedValue({ light: true });
});

describe("isLightPullRequest reads a pull request as light from its declaration and its diff", () => {
  it("is light when its declared pattern and its diff make it light", async () => {
    expect(await isLightPullRequest(context, "/repo", "o/r", 7, PR)).toBe(true);
  });

  it("is not light when its diff does not make it light", async () => {
    vi.mocked(lightFields).mockResolvedValue({
      light: false,
      lightReasons: ["flag off"],
    });
    expect(await isLightPullRequest(context, "/repo", "o/r", 7, PR)).toBe(
      false,
    );
  });

  it("is not light, and reads no diff, when its declaration does not parse", async () => {
    vi.mocked(parseDeclaration).mockReturnValue({
      ok: false,
      reason: "no pattern",
    });
    expect(await isLightPullRequest(context, "/repo", "o/r", 7, PR)).toBe(
      false,
    );
    expect(readDiff).not.toHaveBeenCalled();
  });

  it("reads the diff of the pull request at its own base and head", async () => {
    await isLightPullRequest(context, "/repo", "o/r", 7, PR);
    expect(readDiff).toHaveBeenCalledWith(context, "/repo", "o/r", 7, PR);
    expect(lightFields).toHaveBeenCalledWith(
      context,
      "/repo",
      { pattern: "feature-flagged", idea: undefined },
      [],
      "diff",
    );
  });
});
