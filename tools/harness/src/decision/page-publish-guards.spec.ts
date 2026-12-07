import { beforeEach, describe, expect, it, vi } from "vitest";
import { signedBody } from "../sender/index.js";
import { PageError } from "./page-error.js";
import { renderIndex } from "./page-index.js";
import { refuseUnscheduledRuns } from "./page-live-runs.js";
import { publishPage, type PagePorts } from "./page-publish.js";
import type { Finding } from "./page-shape.js";
import { parseTree, renderTree, withEntry } from "./page-tree.js";

vi.mock("../sender/index.js", () => ({ signedBody: vi.fn() }));
vi.mock("./page-index.js", () => ({ renderIndex: vi.fn() }));
vi.mock("./page-live-runs.js", () => ({ refuseUnscheduledRuns: vi.fn() }));
vi.mock("./page-tree.js", () => ({
  parseTree: vi.fn(),
  renderTree: vi.fn(),
  withEntry: vi.fn(),
}));

const RESEARCH = [{ check: "the finding" }] as unknown as Finding[];
const INPUT = { issue: "3459", html: "<html>page</html>", research: RESEARCH };

function fake() {
  const git = vi.fn(async (_args: readonly string[], _input?: string) => "sha");
  const comment = vi.fn<PagePorts["comment"]>(async () => "url");
  const ports: PagePorts = {
    env: {},
    git,
    issue: async () => ({ number: "3459", repo: "corekraft/kore" }),
    readIssue: vi.fn(),
    scan: vi.fn(async () => undefined),
    openIssues: async () => [],
    comments: async () => [],
    comment,
  };
  return { ports, git, comment };
}

const writes = (git: ReturnType<typeof fake>["git"]) =>
  git.mock.calls
    .map(([args]) => args.join(" "))
    .filter((line) => /^(hash-object -w|mktree|commit-tree|push)/.test(line));

beforeEach(() => {
  vi.mocked(signedBody).mockReturnValue({ body: "signed" });
  vi.mocked(refuseUnscheduledRuns).mockResolvedValue(undefined);
  vi.mocked(renderIndex).mockReturnValue("<html>index</html>");
  vi.mocked(parseTree).mockReturnValue([]);
  vi.mocked(renderTree).mockReturnValue("");
  vi.mocked(withEntry).mockReturnValue([]);
});

describe("publish reads the linked live-run issues before it writes", () => {
  it("hands them the research, the page's issue and the issue-read port", async () => {
    const f = fake();
    await publishPage(f.ports, INPUT);
    expect(refuseUnscheduledRuns).toHaveBeenCalledWith(
      RESEARCH,
      "3459",
      f.ports.readIssue,
    );
  });

  it("writes and posts nothing when one is refused", async () => {
    vi.mocked(refuseUnscheduledRuns).mockRejectedValue(
      new PageError("research[0].settledBy.url: closed"),
    );
    const f = fake();
    await expect(publishPage(f.ports, INPUT)).rejects.toThrow("closed");
    expect(writes(f.git)).toEqual([]);
    expect(f.comment).not.toHaveBeenCalled();
  });
});

describe("publish scans the page and the index before it writes", () => {
  it("scans both files before the first object it writes", async () => {
    const f = fake();
    await publishPage(f.ports, INPUT);
    const scan = vi.mocked(f.ports.scan);
    expect(scan.mock.calls).toEqual([
      ["decisions/3459.html", "<html>page</html>"],
      ["index.html", "<html>index</html>"],
    ]);
    const firstWrite = f.git.mock.calls.findIndex(([args]) =>
      args.includes("-w"),
    );
    expect(firstWrite).toBeGreaterThan(-1);
    expect(Math.max(...scan.mock.invocationCallOrder)).toBeLessThan(
      f.git.mock.invocationCallOrder[firstWrite] ?? 0,
    );
  });

  it.each(["decisions/3459.html", "index.html"])(
    "writes and posts nothing when the scan refuses %s",
    async (refused) => {
      const f = fake();
      vi.mocked(f.ports.scan).mockImplementation(async (file) => {
        if (file === refused) {
          throw new PageError(`flagged ${file}`);
        }
      });
      await expect(publishPage(f.ports, INPUT)).rejects.toThrow(
        `flagged ${refused}`,
      );
      expect(writes(f.git)).toEqual([]);
      expect(f.comment).not.toHaveBeenCalled();
    },
  );
});
