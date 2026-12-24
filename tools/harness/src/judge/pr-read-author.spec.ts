import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import { parsePrView, type PrView } from "./checks.js";
import { fakeDeps } from "./precheck-support.js";
import { readPr } from "./pr-read.js";
import { markerAuthorsOn } from "../marker-author/index.js";

vi.mock("./checks.js");
vi.mock("./local-api.js");
vi.mock("./pr-diff.js");
vi.mock("./none-evidence.js", () => ({ closingOf: vi.fn() }));
vi.mock("../marker-author/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../marker-author/index.js")>()),
  markerAuthorsOn: vi.fn(),
}));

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
  vi.mocked(markerAuthorsOn).mockResolvedValue(true);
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

describe("readPr reads the REST pull request only while marker-known-authors is on", () => {
  it("makes no REST pull request read while marker-known-authors is off", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(false);
    vi.mocked(parsePrView).mockReturnValue(VIEW);
    runner.run
      .mockResolvedValueOnce({ stdout: "out", stderr: "", code: 0 })
      .mockResolvedValueOnce({ stdout: "[[]]", stderr: "", code: 0 });

    const view = await readPr(context(), ROOT, REPO, 42);
    expect(view.author).toBeUndefined();
    expect(runner.run).toHaveBeenCalledTimes(2);
  });

  it("leaves the author unknown when the REST pull request read fails while marker-known-authors is on", async () => {
    vi.mocked(parsePrView).mockReturnValue(VIEW);
    runner.run
      .mockResolvedValueOnce({ stdout: "out", stderr: "", code: 0 })
      .mockResolvedValueOnce({ stdout: "[[]]", stderr: "", code: 0 })
      .mockResolvedValueOnce({ stdout: "", stderr: "HTTP 502", code: 1 });

    const view = await readPr(context(), ROOT, REPO, 42);
    expect(view.author).toBeUndefined();
  });
});
