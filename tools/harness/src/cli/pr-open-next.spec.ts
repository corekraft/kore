import { beforeEach, describe, expect, it, vi } from "vitest";
import { changeOf, profileOf, type Profile } from "../evidence/index.js";
import { JudgeError } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { nextAfterOpen, nextEvidenceCommand } from "./pr-open-next.js";

vi.mock("../evidence/index.js", () => ({
  changeOf: vi.fn(),
  profileOf: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(profileOf).mockReset();
  vi.mocked(profileOf).mockReturnValue(CODE);
  vi.mocked(changeOf).mockReset();
  vi.mocked(changeOf).mockResolvedValue(CHANGE);
});

const URL = "https://github.com/corekraft/kore/pull/9";
const CHANGE = { docsOnly: false, structural: false };
const CODE: Profile = {
  name: "code",
  from: "safety pattern no-behaviour-change",
  diagram: true,
  proof: "tests",
};
const CONTRACT: Profile = {
  name: "contract",
  from: "shape:contract",
  diagram: true,
  proof: "tests",
};
const DOCS: Profile = {
  name: "docs",
  from: "docs-only paths",
  diagram: false,
  proof: "none",
};
const DOCS_STRUCTURAL: Profile = {
  name: "docs",
  from: "docs-only paths with a structure or flow change",
  diagram: true,
  proof: "none",
};
const DECISION: Profile = {
  name: "decision",
  from: "shape:decision",
  diagram: false,
  proof: "brief",
};

describe("nextEvidenceCommand names the pr evidence command the profile needs", () => {
  it("names no --diagram and no --test for a docs-only profile", () => {
    expect(nextEvidenceCommand(9, DOCS, ["npm run kb-check"])).toBe(
      "harness pr evidence 9 --run 'npm run kb-check'",
    );
  });

  it("adds --diagram <file>, and still no --test, for a docs-only change to a structure or flow", () => {
    expect(nextEvidenceCommand(9, DOCS_STRUCTURAL, ["npm run kb-check"])).toBe(
      "harness pr evidence 9 --run 'npm run kb-check' --diagram <file>",
    );
  });

  it("adds --diagram <file> and --test '<command>' for a code profile", () => {
    expect(nextEvidenceCommand(9, CODE, ["npm test"])).toBe(
      "harness pr evidence 9 --run 'npm test' --diagram <file> --test '<command>'",
    );
  });

  it("gives a contract profile the same --diagram and --test as a code profile", () => {
    expect(nextEvidenceCommand(9, CONTRACT, ["npm test"])).toBe(
      nextEvidenceCommand(9, CODE, ["npm test"]),
    );
  });

  it("names no --diagram and no --test for a decision profile, which needs its brief instead", () => {
    expect(nextEvidenceCommand(9, DECISION, ["npm test"])).toBe(
      "harness pr evidence 9 --run 'npm test'",
    );
  });

  it("quotes a command that holds a single quote, so the line pastes into a shell", () => {
    expect(nextEvidenceCommand(9, DOCS, ["echo 'hi'"])).toBe(
      "harness pr evidence 9 --run 'echo '\\''hi'\\'''",
    );
  });

  it("writes a --run placeholder when no command was given, since pr evidence refuses without one", () => {
    expect(nextEvidenceCommand(9, CODE, [])).toBe(
      "harness pr evidence 9 --run '<command>' --diagram <file> --test '<command>'",
    );
  });
});

function readingContext(stdout: string, code = 0) {
  const run = vi.fn().mockResolvedValue({ code, stdout, stderr: "boom" });
  const context = {
    json: false,
    deps: { runner: { run }, root: () => Promise.resolve("/repo") },
  } as unknown as CommandContext;
  return { context, run };
}

const VIEW = JSON.stringify({
  body: "Safety pattern: no-behaviour-change\n",
  labels: [{ name: "shape:contract" }],
  files: [{ path: "tools/harness/src/a.ts" }],
});

describe("nextAfterOpen reads the opened pull request the way pr evidence does", () => {
  it("reads the labels, body and changed files of the PR named by the URL", async () => {
    const { context, run } = readingContext(VIEW);
    await nextAfterOpen(context, URL, []);
    expect(run).toHaveBeenCalledWith(
      "gh",
      [
        "pr",
        "view",
        "9",
        "--repo",
        "corekraft/kore",
        "--json",
        "body,labels,files",
      ],
      { cwd: "/repo" },
    );
  });

  it("chooses the profile from the labels and body, and the change from the changed paths", async () => {
    const { context, run } = readingContext(VIEW);
    await nextAfterOpen(context, URL, []);
    expect(changeOf).toHaveBeenCalledWith(
      { run },
      { pr: 9, repo: "corekraft/kore", root: "/repo" },
      ["tools/harness/src/a.ts"],
    );
    expect(profileOf).toHaveBeenCalledWith(
      ["shape:contract"],
      "Safety pattern: no-behaviour-change\n",
      CHANGE,
    );
  });

  it("returns the command for the profile it chose, with the --run commands it was given", async () => {
    const { context } = readingContext(VIEW);
    expect(await nextAfterOpen(context, URL, ["npm test"])).toEqual({
      command:
        "harness pr evidence 9 --run 'npm test' --diagram <file> --test '<command>'",
    });
  });

  it("returns no line, and reads nothing, when the URL names no pull request", async () => {
    const { context, run } = readingContext(VIEW);
    expect(await nextAfterOpen(context, "gh said nothing", [])).toEqual({});
    expect(run).not.toHaveBeenCalled();
  });
});

describe("nextAfterOpen warns in place of a line when the command cannot be named", () => {
  it("warns with the rerun to type when gh cannot read the PR, and names the PR", async () => {
    const { context } = readingContext("", 1);
    expect(await nextAfterOpen(context, URL, [])).toEqual({
      warning: expect.stringContaining(
        "gh pr view failed for PR #9: boom. Run harness pr evidence 9 --run <command>...",
      ) as unknown,
    });
  });

  it("warns when gh prints output it cannot read, rather than naming a profile", async () => {
    const { context } = readingContext("not json");
    expect(await nextAfterOpen(context, URL, [])).toEqual({
      warning: expect.stringContaining(
        "unreadable output for PR #9",
      ) as unknown,
    });
  });

  it("warns with the reason when the profile cannot be chosen, such as two shape labels", async () => {
    vi.mocked(profileOf).mockImplementation(() => {
      throw new JudgeError("The PR carries 2 shape labels.");
    });
    const { context } = readingContext(VIEW);
    expect(await nextAfterOpen(context, URL, [])).toEqual({
      warning: "The PR carries 2 shape labels.",
    });
  });

  it("rethrows an error it does not expect, rather than reading it as a warning", async () => {
    const unexpected = new Error("disk gone");
    vi.mocked(profileOf).mockImplementation(() => {
      throw unexpected;
    });
    const { context } = readingContext(VIEW);
    await expect(nextAfterOpen(context, URL, [])).rejects.toBe(unexpected);
  });
});
