import { beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { writeEvidenceFor } from "./pr-evidence-command.js";
import { evidenceAfterOpen } from "./pr-open-evidence.js";

vi.mock("./pr-evidence-command.js", () => ({
  writeEvidenceFor: vi.fn(),
}));

const URL = "https://github.com/corekraft/kore/pull/2203";
const PROFILE = {
  name: "code",
  from: "safety pattern no-behaviour-change",
  diagram: true,
  proof: "tests",
} as const;
const context = {} as CommandContext;

beforeEach(() => {
  vi.mocked(writeEvidenceFor).mockReset();
});

describe("pr open runs pr evidence for the PR it just opened", () => {
  it("runs the --run commands for the PR number in the URL gh printed", async () => {
    vi.mocked(writeEvidenceFor).mockResolvedValue({
      head: "abc",
      profile: PROFILE,
      runs: [{ command: "npm test", code: 0, output: "ok\n" }],
    });
    await evidenceAfterOpen(context, URL, ["npm test"]);
    expect(writeEvidenceFor).toHaveBeenCalledWith(context, 2203, ["npm test"]);
  });

  it("reports no warning when every command exits 0", async () => {
    vi.mocked(writeEvidenceFor).mockResolvedValue({
      head: "abc",
      profile: PROFILE,
      runs: [{ command: "npm test", code: 0, output: "ok\n" }],
    });
    expect(await evidenceAfterOpen(context, URL, ["npm test"])).toEqual([]);
  });

  it("reports a failed command as a warning, and never throws over it", async () => {
    vi.mocked(writeEvidenceFor).mockResolvedValue({
      head: "abc",
      profile: PROFILE,
      runs: [{ command: "npm run lint", code: 1, output: "bad\n" }],
    });
    const warnings = await evidenceAfterOpen(context, URL, ["npm run lint"]);
    expect(warnings).toEqual([
      expect.stringContaining("1 of 1 command(s) exited non-zero"),
    ]);
  });

  it("reports a refusal as a warning that names it, and leaves the PR open", async () => {
    vi.mocked(writeEvidenceFor).mockRejectedValue(
      new JudgeError("harness pr evidence refuses to run 1 command(s)"),
    );
    expect(await evidenceAfterOpen(context, URL, ["kubectl get pods"])).toEqual(
      [
        "pr evidence did not write the Evidence section: harness pr evidence refuses to run 1 command(s)",
      ],
    );
  });

  it("reports a PR run with no --run as a missing-part warning", async () => {
    vi.mocked(writeEvidenceFor).mockRejectedValue(
      new JudgeError("Missing --run. Run `harness pr evidence <pr> --run`."),
    );
    const warnings = await evidenceAfterOpen(context, URL, []);
    expect(warnings).toEqual([expect.stringContaining("Missing --run.")]);
  });

  it("rethrows an error it does not expect, rather than reading it as a warning", async () => {
    const unexpected = new Error("disk gone");
    vi.mocked(writeEvidenceFor).mockRejectedValue(unexpected);
    await expect(evidenceAfterOpen(context, URL, ["npm test"])).rejects.toBe(
      unexpected,
    );
  });

  it("runs nothing and warns when gh printed no PR number", async () => {
    const warnings = await evidenceAfterOpen(context, "gh said nothing", [
      "npm test",
    ]);
    expect(writeEvidenceFor).not.toHaveBeenCalled();
    expect(warnings).toEqual([
      expect.stringContaining("pr evidence was not run"),
    ]);
  });
});

describe("pr open's rerun hints name the flags a code profile needs", () => {
  it("names --diagram and --test in the hint for a failed command, since a code profile refuses without them", async () => {
    vi.mocked(writeEvidenceFor).mockResolvedValue({
      head: "abc",
      profile: PROFILE,
      runs: [{ command: "npm run lint", code: 1, output: "bad\n" }],
    });
    const [warning] = await evidenceAfterOpen(context, URL, ["npm run lint"]);
    expect(warning).toMatch(/--diagram <file>/);
    expect(warning).toMatch(/--test '<command>'/);
  });

  it("names --diagram and --test in the hint for a PR number gh did not print", async () => {
    const [warning] = await evidenceAfterOpen(context, "gh said nothing", [
      "npm test",
    ]);
    expect(warning).toMatch(/--diagram <file>/);
    expect(warning).toMatch(/--test '<command>'/);
  });
});
