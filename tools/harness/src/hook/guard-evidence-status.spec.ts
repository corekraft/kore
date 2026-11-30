import { beforeEach, describe, expect, it, vi } from "vitest";
import { block } from "./guard-verdict.js";
import { checkEvidenceStatus } from "./guard-evidence-status.js";

vi.mock("./guard-verdict.js");

const BLOCKED = {
  action: "block",
  rule: "evidence-status",
  message: "[guard:evidence-status] stub",
} as const;

const MESSAGE =
  "The kore/evidence commit status carries a digest of the PR body's Evidence section, and only harness pr evidence posts it, after running the checks it names at the head. A status posted by hand claims evidence no run produced. " +
  "Instead, run `harness pr evidence <pr> --run <command>...`, with the --diagram and --test flags its profile needs.";

beforeEach(() => {
  vi.mocked(block).mockReset();
  vi.mocked(block).mockReturnValue(BLOCKED);
});

describe("checkEvidenceStatus: a kore/evidence status posted by hand (ADR 0195)", () => {
  it.each([
    [
      "gh api with -f fields",
      "gh",
      [
        "api",
        "repos/corekraft/kore/statuses/abc123",
        "-f",
        "state=success",
        "-f",
        "context=kore/evidence",
      ],
    ],
    [
      "gh api with an explicit POST and a leading slash",
      "gh",
      [
        "api",
        "-X",
        "POST",
        "/repos/corekraft/kore/statuses/abc123",
        "--field",
        "context=kore/evidence",
      ],
    ],
    [
      "gh api with a glued --raw-field",
      "gh",
      [
        "api",
        "repos/{owner}/{repo}/statuses/abc123",
        "--raw-field=context=kore/evidence",
      ],
    ],
    [
      "curl with a JSON body",
      "curl",
      [
        "-X",
        "POST",
        "https://api.github.com/repos/corekraft/kore/statuses/abc123",
        "-d",
        '{"state":"success","context":"kore/evidence"}',
      ],
    ],
  ])(
    "refuses %s, naming harness pr evidence as the fix",
    (_form, name, args) => {
      expect(checkEvidenceStatus(name, args)).toBe(BLOCKED);
      expect(block).toHaveBeenCalledWith("evidence-status", MESSAGE);
    },
  );
});

describe("checkEvidenceStatus: what it leaves alone", () => {
  it.each([
    [
      "harness pr evidence",
      "node",
      ["skills/bin/harness.mjs", "pr", "evidence", "12", "--run", "npm test"],
    ],
    ["the harness binary", "harness", ["pr", "evidence", "12"]],
    [
      "another commit status by gh api",
      "gh",
      [
        "api",
        "repos/corekraft/kore/statuses/abc123",
        "-f",
        "state=success",
        "-f",
        "context=ci/build",
      ],
    ],
    [
      "another commit status by curl",
      "curl",
      [
        "https://api.github.com/repos/corekraft/kore/statuses/abc123",
        "-d",
        '{"context":"ci/build"}',
      ],
    ],
    [
      "a read of a commit's statuses that selects kore/evidence",
      "gh",
      [
        "api",
        "repos/corekraft/kore/commits/abc123/statuses",
        "--jq",
        '.[] | select(.context=="kore/evidence")',
      ],
    ],
    [
      "a curl read of a commit's statuses",
      "curl",
      [
        "https://api.github.com/repos/corekraft/kore/commits/abc123/statuses?context=kore/evidence",
      ],
    ],
    [
      "gh pr view naming kore/evidence",
      "gh",
      [
        "pr",
        "view",
        "12",
        "--json",
        "statusCheckRollup",
        "-q",
        "kore/evidence",
      ],
    ],
    [
      "an echo of the endpoint",
      "echo",
      ["repos/o/r/statuses/abc123", "context=kore/evidence"],
    ],
  ])("allows %s", (_form, name, args) => {
    expect(checkEvidenceStatus(name, args)).toBeNull();
    expect(block).not.toHaveBeenCalled();
  });
});
