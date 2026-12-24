import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import { parsePrView, type PrView } from "./checks.js";
import { fakeDeps } from "./precheck-support.js";
import { readPr } from "./pr-read.js";

vi.mock("./checks.js");
vi.mock("./local-api.js");
vi.mock("./pr-diff.js");
vi.mock("./none-evidence.js", () => ({ closingOf: vi.fn() }));

const ROOT = "/repo";
const REPO = "corekraft/kore";
const VIEW: PrView = {
  baseSha: "base0000",
  body: "",
  comments: [],
  headCommittedAt: undefined,
  headSha: "head1111",
  rollup: [],
};
const runner = { run: vi.fn<Runner["run"]>() };
const context = (): CommandContext => ({
  json: false,
  options: {},
  deps: fakeDeps(runner),
});

beforeEach(() => {
  vi.resetAllMocks();
  runner.run.mockResolvedValue({ stdout: "out", stderr: "", code: 0 });
});

describe("readPr reads the author of the pull request from REST", () => {
  const answersTo = (...stdouts: string[]) => {
    for (const stdout of stdouts) {
      runner.run.mockResolvedValueOnce({ stdout, stderr: "", code: 0 });
    }
  };

  it("reads the user of the pull request with its login and account type", async () => {
    vi.mocked(parsePrView).mockReturnValue(VIEW);
    answersTo(
      "out",
      "[[]]",
      JSON.stringify({ user: { login: "owner", type: "User" } }),
    );

    expect(await readPr(context(), ROOT, REPO, 42)).toMatchObject({
      author: { login: "owner", type: "User" },
    });
    expect(runner.run).toHaveBeenNthCalledWith(
      3,
      "gh",
      ["api", "repos/corekraft/kore/pulls/42"],
      {
        cwd: ROOT,
      },
    );
  });

  it("leaves the author unknown when REST names no user, so no author marker counts", async () => {
    vi.mocked(parsePrView).mockReturnValue(VIEW);
    answersTo("out", "[[]]", "{}");

    const view = await readPr(context(), ROOT, REPO, 42);
    expect(view.author).toBeUndefined();
  });
});
