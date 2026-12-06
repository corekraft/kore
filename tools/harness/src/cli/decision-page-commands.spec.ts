import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkPage, PageError, publishPage } from "../decision/index.js";
import { contextWith } from "./command-support.js";
import { pageCommands } from "./decision-page-commands.js";
import { pagePorts } from "./decision-page-ports.js";

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  checkPage: vi.fn(),
  publishPage: vi.fn(),
}));
vi.mock("./decision-page-ports.js", () => ({ pagePorts: vi.fn() }));

const ROOT = "/repo";
const PORTS = { sentinel: "ports" };
const PAGE_URL = "https://corekraft.github.io/kore/decisions/3459.html";

function fakeDeps(readFile: (path: string) => Promise<string>) {
  return {
    root: vi.fn(() => Promise.resolve(ROOT)),
    fs: { readFile: vi.fn(readFile) },
    cwd: "/work",
    stdout: vi.fn<(text: string) => void>(),
    stderr: vi.fn<(text: string) => void>(),
    env: {},
  };
}

const PAGE = async () => "<html></html>";

function run(
  operand: string | undefined,
  options: Record<string, string | boolean> = {
    issue: "3459",
    file: "page.html",
  },
  readFile: (path: string) => Promise<string> = PAGE,
) {
  const deps = fakeDeps(readFile);
  const context = contextWith(deps, options, false, operand);
  const result = pageCommands["page"]?.run(context) ?? Promise.resolve(-1);
  return { deps, result };
}

beforeEach(() => {
  vi.mocked(pagePorts).mockReturnValue(PORTS as never);
});

describe("the page command refuses a call it cannot act on, with a usage code", () => {
  it("takes only the operands check and publish", async () => {
    const { result, deps } = run("delete");
    expect(await result).toBe(2);
    expect(deps.stderr.mock.calls.join("")).toMatch(/check or publish/);
    expect(deps.fs.readFile).not.toHaveBeenCalled();
  });

  it("needs --issue as a whole issue number", async () => {
    expect(await run("check", { issue: "3459x", file: "p.html" }).result).toBe(
      2,
    );
    expect(await run("check", { file: "p.html" }).result).toBe(2);
  });

  it("needs --file", async () => {
    expect(await run("check", { issue: "3459" }).result).toBe(2);
  });
});

describe("check reads one page and reports it without writing", () => {
  it("passes a page that the check accepts, with exit 0 and no publish", async () => {
    vi.mocked(checkPage).mockReturnValue([]);
    const { result, deps } = run("check");
    expect(await result).toBe(0);
    expect(deps.stdout.mock.calls.join("")).toContain("passes ADR 0223 rule 3");
    expect(publishPage).not.toHaveBeenCalled();
  });

  it("names every problem on stderr and exits 1 when the page is refused", async () => {
    vi.mocked(checkPage).mockReturnValue(["Intent", "Evidence"]);
    const { result, deps } = run("check");
    expect(await result).toBe(1);
    expect(deps.stderr.mock.calls.join("")).toContain("- Intent");
    expect(deps.stderr.mock.calls.join("")).toContain("- Evidence");
    expect(publishPage).not.toHaveBeenCalled();
  });

  it("checks the page for the issue it names", async () => {
    vi.mocked(checkPage).mockReturnValue([]);
    await run("check", { issue: "3459", file: "p.html" }).result;
    expect(checkPage).toHaveBeenCalledWith("<html></html>", "3459");
  });

  it("reads the file from the working directory, not the root", async () => {
    vi.mocked(checkPage).mockReturnValue([]);
    const { deps, result } = run("check", {
      issue: "3459",
      file: "decisions/p.html",
    });
    await result;
    expect(deps.fs.readFile).toHaveBeenCalledWith("/work/decisions/p.html");
  });

  it("refuses a file it cannot read, naming the path", async () => {
    const { deps, result } = run(
      "check",
      { issue: "3459", file: "missing.html" },
      () => Promise.reject(new Error("ENOENT")),
    );
    expect(await result).toBe(1);
    expect(deps.stderr.mock.calls.join("")).toContain("missing.html");
  });
});

describe("publish checks the page, then publishes it through the ports", () => {
  it("reports a changed page with its URL and exits 0", async () => {
    vi.mocked(publishPage).mockResolvedValue({
      state: "published",
      pageUrl: PAGE_URL,
      commitSha: "abc1234",
      commentUrl: "https://github.com/c#1",
    });
    const { result, deps } = run("publish");
    expect(await result).toBe(0);
    expect(deps.stdout.mock.calls.join("")).toContain(
      `Published the decision page for #3459: ${PAGE_URL}`,
    );
    expect(publishPage).toHaveBeenCalledWith(PORTS, {
      issue: "3459",
      html: "<html></html>",
    });
  });

  it("says a page already on owner-pages and linked is unchanged, and writes nothing", async () => {
    vi.mocked(publishPage).mockResolvedValue({
      state: "unchanged",
      pageUrl: PAGE_URL,
    });
    const { result, deps } = run("publish");
    expect(await result).toBe(0);
    expect(deps.stdout.mock.calls.join("")).toMatch(/unchanged/);
  });

  it("names a refusal and exits 1 without a stack trace", async () => {
    vi.mocked(publishPage).mockRejectedValue(new PageError("push refused"));
    const { result, deps } = run("publish");
    expect(await result).toBe(1);
    expect(deps.stderr.mock.calls.join("")).toContain("push refused");
  });

  it("lets an error it does not know about through, so a bug is not reported as a refusal", async () => {
    vi.mocked(publishPage).mockRejectedValue(new TypeError("bug"));
    await expect(run("publish").result).rejects.toThrow(TypeError);
  });
});
