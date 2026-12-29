import { beforeEach, describe, expect, it, vi } from "vitest";
import { noTestsIn } from "../evidence/index.js";
import { JudgeError } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { evidenceInCiOn } from "./evidence-in-ci-flag.js";
import { refuseBlocked, writeEvidenceFor } from "./pr-evidence-command.js";
import { onActionsWhenOn } from "./pr-evidence-route.js";
import { evidenceAfterOpen } from "./pr-open-evidence.js";
import { fixture } from "./pr-open-support.js";

vi.mock("../evidence/index.js", () => ({
  noTestLine: vi.fn((why: string) => `Ran no test (report only): ${why}`),
  noTestsIn: vi.fn(),
}));
vi.mock("./evidence-in-ci-flag.js", () => ({
  evidenceInCiOn: vi.fn<(context: CommandContext) => Promise<boolean>>(),
}));
vi.mock("./pr-evidence-command.js", () => ({
  refuseBlocked: vi.fn(),
  writeEvidenceFor: vi.fn(),
}));
vi.mock("./pr-evidence-route.js", () => ({
  onActionsWhenOn: vi.fn(),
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
  vi.mocked(noTestsIn).mockReset();
  vi.mocked(noTestsIn).mockReturnValue([]);
  vi.mocked(writeEvidenceFor).mockReset();
  vi.mocked(refuseBlocked).mockReset();
  vi.mocked(onActionsWhenOn).mockReset();
  vi.mocked(onActionsWhenOn).mockResolvedValue(undefined);
  vi.mocked(evidenceInCiOn).mockReset();
  vi.mocked(evidenceInCiOn).mockResolvedValue(false);
});

describe("pr open keeps its evidence on this host while evidence-in-ci is off, as on main", () => {
  it("runs the --run commands here and never starts the workflow, even while evidence-on-actions is on", async () => {
    vi.mocked(onActionsWhenOn).mockResolvedValue(0);
    vi.mocked(writeEvidenceFor).mockResolvedValue({
      head: "abc",
      profile: PROFILE,
      runs: [{ command: "npm test", code: 0, output: "ok\n" }],
    });
    expect(await evidenceAfterOpen(context, URL, ["npm test"])).toEqual([]);
    expect(writeEvidenceFor).toHaveBeenCalledWith(context, 2203, ["npm test"]);
    expect(onActionsWhenOn).not.toHaveBeenCalled();
    expect(refuseBlocked).not.toHaveBeenCalled();
  });

  it("warns about a failed command exactly as on main, and never starts the workflow", async () => {
    vi.mocked(writeEvidenceFor).mockResolvedValue({
      head: "abc",
      profile: PROFILE,
      runs: [{ command: "npm run lint", code: 1, output: "bad\n" }],
    });
    expect(await evidenceAfterOpen(context, URL, ["npm run lint"])).toEqual([
      "1 of 1 command(s) exited non-zero, so the kore/evidence status is failure. Fix them, then rerun harness pr evidence 2203 --run <command>... --diagram <file> --test '<command>'... with the --diagram and --test its profile needs.",
    ]);
    expect(onActionsWhenOn).not.toHaveBeenCalled();
  });
});

describe("pr open warns about a command that ran no test", () => {
  it("names it, although it exits 0", async () => {
    vi.mocked(noTestsIn).mockReturnValue(["`npm test` ran no test."]);
    vi.mocked(writeEvidenceFor).mockResolvedValue({
      head: "abc",
      profile: PROFILE,
      runs: [{ command: "npm test", code: 0, output: "none\n" }],
    });
    expect(await evidenceAfterOpen(context, URL, ["npm test"])).toEqual([
      "Ran no test (report only): `npm test` ran no test.",
    ]);
  });
});

describe("pr open runs its evidence in the evidence workflow while evidence-in-ci and evidence-on-actions are on", () => {
  beforeEach(() => {
    vi.mocked(evidenceInCiOn).mockResolvedValue(true);
  });

  it("starts the workflow for the PR's --run commands, and writes nothing on this host", async () => {
    vi.mocked(onActionsWhenOn).mockResolvedValue(0);
    expect(await evidenceAfterOpen(context, URL, ["npm test"])).toEqual([]);
    expect(onActionsWhenOn).toHaveBeenCalledWith(
      expect.anything(),
      2203,
      { commands: ["npm test"], tests: [] },
      expect.any(Function),
    );
    expect(writeEvidenceFor).not.toHaveBeenCalled();
  });

  it("refuses a run with no --run before the workflow starts, through the same check pr evidence uses", async () => {
    vi.mocked(refuseBlocked).mockRejectedValue(
      new JudgeError("Missing --run. Run `harness pr evidence <pr> --run`."),
    );
    vi.mocked(onActionsWhenOn).mockImplementation(
      async (_c, _pr, _in, refuse) => {
        await refuse();
        return 0;
      },
    );
    const warnings = await evidenceAfterOpen(context, URL, []);
    expect(refuseBlocked).toHaveBeenCalledWith(context, [], []);
    expect(warnings).toEqual([
      "pr evidence did not write the Evidence section: Missing --run. Run `harness pr evidence <pr> --run`.",
    ]);
    expect(writeEvidenceFor).not.toHaveBeenCalled();
  });

  it("warns when the workflow run did not succeed, and names the rerun with the --diagram and --test its profile needs, and the --args-json rerun on this host for a fork head", async () => {
    vi.mocked(onActionsWhenOn).mockResolvedValue(1);
    expect(await evidenceAfterOpen(context, URL, ["npm run lint"])).toEqual([
      `The evidence workflow run for this pull request did not succeed, so its Evidence section may name a failing command or none. Read its log with the gh run view command printed above, fix it, then rerun harness pr evidence 2203 --run <command>... --diagram <file> --test '<command>'... with the --diagram and --test its profile needs. A fork head is refused by the workflow, so for a fork head run harness pr evidence 2203 --args-json '["--run","<command>","--test","<command>","--diagram","<Mermaid text>"]' on this host instead, where a --diagram value is Mermaid text, not a file.`,
    ]);
  });

  it("prints the workflow's run line on stderr, so the PR URL stays the only line pr open prints on stdout", async () => {
    const { context: withDeps, stdout, stderr } = fixture({}, true);
    vi.mocked(onActionsWhenOn).mockImplementation(async (routed) => {
      routed.deps.stdout('{"pr":2203,"conclusion":"success"}\n');
      return 0;
    });
    await evidenceAfterOpen(withDeps, URL, ["npm test"]);
    expect(stdout).not.toHaveBeenCalled();
    expect(stderr).toHaveBeenCalledWith('{"pr":2203,"conclusion":"success"}\n');
  });

  it("runs on this host when evidence-on-actions is off, since the route then leaves the run here, so evidence-in-ci alone has no effect", async () => {
    vi.mocked(onActionsWhenOn).mockResolvedValue(undefined);
    vi.mocked(writeEvidenceFor).mockResolvedValue({
      head: "abc",
      profile: PROFILE,
      runs: [{ command: "npm test", code: 0, output: "ok\n" }],
    });
    expect(await evidenceAfterOpen(context, URL, ["npm test"])).toEqual([]);
    expect(writeEvidenceFor).toHaveBeenCalledWith(context, 2203, ["npm test"]);
  });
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
