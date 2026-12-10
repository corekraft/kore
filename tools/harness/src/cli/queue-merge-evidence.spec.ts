import { beforeEach, describe, expect, it, vi } from "vitest";
import { verdictHeads } from "../judge/index.js";
import { contextWith } from "./command-support.js";
import { gh } from "./queue-gh.js";
import { evidenceAt } from "./queue-merge-evidence.js";

vi.mock("./queue-gh.js", () => ({ gh: vi.fn() }));
vi.mock("../judge/index.js", () => ({ verdictHeads: vi.fn() }));

const HEAD = "a".repeat(40);
const OLDER = "c".repeat(40);
const MIDDLE = "d".repeat(40);
const PULL = { pr: 7, head: HEAD, base: "main" };
const SCOPE = {
  context: contextWith({ runner: { run: vi.fn() } }),
  repo: "o/r",
  root: "/repo",
  carryOn: true,
};
const COMMITS = "repos/o/r/pulls/7/commits?per_page=100";
const status = (sha: string) => `repos/o/r/commits/${sha}/status`;
const commits = (...shas: string[]) =>
  JSON.stringify(shas.map((sha) => ({ sha })));
const state = (value: string) =>
  JSON.stringify({ statuses: [{ context: "kore/evidence", state: value }] });
const NONE = JSON.stringify({ statuses: [] });

function answersBy(answers: Record<string, string>): void {
  vi.mocked(gh).mockImplementation((_context, args) =>
    Promise.resolve(answers[args[1] ?? ""] ?? NONE),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("evidenceAt counts an earlier head's status when verdict-carry carries it", () => {
  it("counts the status on an earlier head that a clean merge of main carries to the head", async () => {
    vi.mocked(verdictHeads).mockResolvedValue([HEAD, OLDER]);
    answersBy({
      [COMMITS]: commits(OLDER, HEAD),
      [status(OLDER)]: state("success"),
    });
    expect(await evidenceAt(SCOPE, PULL)).toBe(HEAD);
  });

  it("asks verdict-carry about the PR's base and its earlier commits, newest first", async () => {
    vi.mocked(verdictHeads).mockResolvedValue([HEAD]);
    answersBy({ [COMMITS]: commits(OLDER, MIDDLE, HEAD) });
    await evidenceAt(SCOPE, PULL);
    expect(verdictHeads).toHaveBeenCalledWith(
      SCOPE.context.deps.runner,
      expect.objectContaining({ base: "main", earlierHeads: [MIDDLE, OLDER] }),
    );
  });

  it("names no evidence, and reads no commit list, when verdict-carry is off", async () => {
    answersBy({
      [COMMITS]: commits(OLDER, HEAD),
      [status(OLDER)]: state("success"),
    });
    expect(
      await evidenceAt({ ...SCOPE, carryOn: false }, PULL),
    ).toBeUndefined();
    expect(gh).toHaveBeenCalledTimes(1);
  });

  it("lets the newest earlier status decide, so a failure on a newer head blocks an older success", async () => {
    vi.mocked(verdictHeads).mockResolvedValue([HEAD, MIDDLE, OLDER]);
    answersBy({
      [COMMITS]: commits(OLDER, MIDDLE, HEAD),
      [status(MIDDLE)]: state("failure"),
      [status(OLDER)]: state("success"),
    });
    expect(await evidenceAt(SCOPE, PULL)).toBeUndefined();
  });

  it("names no evidence on an earlier head that no clean merge of main carries", async () => {
    vi.mocked(verdictHeads).mockResolvedValue([HEAD]);
    answersBy({
      [COMMITS]: commits(OLDER, HEAD),
      [status(OLDER)]: state("success"),
    });
    expect(await evidenceAt(SCOPE, PULL)).toBeUndefined();
  });
});
