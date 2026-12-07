import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PageError,
  parsePage,
  publishPage,
  renderPage,
} from "../decision/index.js";
import { contextWith } from "./command-support.js";
import { pageCommands } from "./decision-page-commands.js";
import { pagePorts } from "./decision-page-ports.js";
import { bodyEditedAt } from "./decision-page-state.js";

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  parsePage: vi.fn(),
  renderPage: vi.fn(),
  publishPage: vi.fn(),
}));
vi.mock("./decision-page-ports.js", () => ({ pagePorts: vi.fn() }));
vi.mock("./decision-page-state.js", () => ({ bodyEditedAt: vi.fn() }));

const ROOT = "/repo";
const PORTS = {
  sentinel: "ports",
  issue: vi.fn(async () => ({ number: "3459", repo: "corekraft/kore" })),
};
const EDITED = "2026-12-07T10:00:00Z";
const PAGE_URL = "https://corekraft.github.io/kore/decisions/3459.html";
const CONTENT = { sentinel: "content", research: ["finding"] };

function fakeDeps(readFile: (path: string) => Promise<string>) {
  return {
    root: vi.fn(() => Promise.resolve(ROOT)),
    fs: { readFile: vi.fn(readFile), writeFile: vi.fn(async () => undefined) },
    cwd: "/work",
    stdout: vi.fn<(text: string) => void>(),
    stderr: vi.fn<(text: string) => void>(),
    env: {},
  };
}

const fsError = (code: string) => Object.assign(new Error(code), { code });

const JSON_TEXT = async () => '{"page":true}';

function run(
  operand: string | undefined,
  more: string[] = ["3459", "page.json"],
  options: Record<string, string | boolean> = {},
  readFile: (path: string) => Promise<string> = JSON_TEXT,
  json = false,
) {
  const deps = fakeDeps(readFile);
  const context = { ...contextWith(deps, options, json, operand), more };
  const result = pageCommands["page"]?.run(context) ?? Promise.resolve(-1);
  return { deps, result };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(pagePorts).mockReturnValue(PORTS as never);
  vi.mocked(parsePage).mockReturnValue(CONTENT as never);
  vi.mocked(renderPage).mockReturnValue("<html>page</html>");
  vi.mocked(bodyEditedAt).mockResolvedValue(EDITED);
});

describe("the page command refuses a call it cannot act on, with a usage code", () => {
  it("takes only check, render and publish", async () => {
    const { result, deps } = run("delete");
    expect(await result).toBe(2);
    expect(deps.stderr.mock.calls.join("")).toMatch(/check, render or publish/);
    expect(deps.fs.readFile).not.toHaveBeenCalled();
  });

  it("needs the issue as a whole number", async () => {
    expect(await run("check", ["3459x", "p.json"]).result).toBe(2);
    expect(await run("check", []).result).toBe(2);
  });

  it("needs the file", async () => {
    expect(await run("check", ["3459"]).result).toBe(2);
  });

  it("needs --out for render, and refuses it for check and publish", async () => {
    expect(await run("render").result).toBe(2);
    expect(
      await run("check", ["3459", "p.json"], { out: "x.html" }).result,
    ).toBe(2);
    const published = run("publish", ["3459", "p.json"], { out: "x.html" });
    expect(await published.result).toBe(2);
    expect(publishPage).not.toHaveBeenCalled();
    expect(published.deps.fs.writeFile).not.toHaveBeenCalled();
  });
});

describe("check validates a page and writes nothing", () => {
  it("passes a valid file with exit 0, and renders it once to be sure it can be", async () => {
    const { result, deps } = run("check");
    expect(await result).toBe(0);
    expect(deps.stdout.mock.calls.join("")).toBe(
      "Decision page for #3459 is valid: page.json\n",
    );
    expect(parsePage).toHaveBeenCalledWith('{"page":true}');
    expect(renderPage).toHaveBeenCalledWith(CONTENT, "3459");
  });

  it("never writes a file and never publishes", async () => {
    const { result, deps } = run("check");
    await result;
    expect(deps.fs.writeFile).not.toHaveBeenCalled();
    expect(publishPage).not.toHaveBeenCalled();
    expect(pagePorts).not.toHaveBeenCalled();
  });

  it("prints a machine-readable result with --json", async () => {
    const { result, deps } = run(
      "check",
      ["3459", "page.json"],
      {},
      JSON_TEXT,
      true,
    );
    await result;
    expect(deps.stdout.mock.calls.join("")).toBe(
      '{"ok":true,"issue":"3459","file":"page.json"}\n',
    );
  });

  it("names every problem on stderr and exits 1 when the file is refused", async () => {
    vi.mocked(parsePage).mockImplementation(() => {
      throw new PageError("The page file has 1 problem:\n- cost: missing.");
    });
    const { result, deps } = run("check");
    expect(await result).toBe(1);
    expect(deps.stderr.mock.calls.join("")).toContain("- cost: missing.");
    expect(deps.fs.writeFile).not.toHaveBeenCalled();
  });

  it("reads the file from the working directory, not the root", async () => {
    const { deps, result } = run("check", ["3459", "pages/p.json"]);
    await result;
    expect(deps.fs.readFile).toHaveBeenCalledWith("/work/pages/p.json");
  });

  it("refuses a file it cannot read, naming the reason", async () => {
    const { deps, result } = run("check", ["3459", "missing.json"], {}, () =>
      Promise.reject(fsError("ENOENT")),
    );
    expect(await result).toBe(1);
    expect(deps.stderr.mock.calls.join("")).toContain("ENOENT");
  });
});

describe("render writes the page to a local file for preview", () => {
  it("writes the rendered HTML to --out, relative to the working directory", async () => {
    const { result, deps } = run("render", ["3459", "page.json"], {
      out: "preview/3459.html",
    });
    expect(await result).toBe(0);
    expect(deps.fs.writeFile).toHaveBeenCalledWith(
      "/work/preview/3459.html",
      "<html>page</html>",
    );
    expect(publishPage).not.toHaveBeenCalled();
  });

  it("writes nothing when the file is refused", async () => {
    vi.mocked(parsePage).mockImplementation(() => {
      throw new PageError("refused");
    });
    const { result, deps } = run("render", ["3459", "page.json"], {
      out: "o.html",
    });
    expect(await result).toBe(1);
    expect(deps.fs.writeFile).not.toHaveBeenCalled();
  });
});

describe("render names a file it cannot write", () => {
  it("exits 1 with the path and the reason", async () => {
    const { deps, result } = run("render", ["3459", "page.json"], {
      out: "nodir/o.html",
    });
    deps.fs.writeFile.mockRejectedValueOnce(fsError("ENOENT"));
    expect(await result).toBe(1);
    expect(deps.stderr.mock.calls.join("")).toContain("nodir/o.html");
  });
});

describe("a file failure that no path fix would cure is not reported as a refusal", () => {
  it("lets a read error of another kind through", async () => {
    const { result } = run("check", ["3459", "page.json"], {}, () =>
      Promise.reject(fsError("EIO")),
    );
    await expect(result).rejects.toThrow("EIO");
  });

  it("lets a write error of another kind through", async () => {
    const { deps, result } = run("render", ["3459", "page.json"], {
      out: "o.html",
    });
    deps.fs.writeFile.mockRejectedValueOnce(fsError("EIO"));
    await expect(result).rejects.toThrow("EIO");
  });

  it.each(["EACCES", "EPERM", "EISDIR", "ENOTDIR"])(
    "refuses a read that fails with %s",
    async (code) => {
      const { result } = run("check", ["3459", "page.json"], {}, () =>
        Promise.reject(fsError(code)),
      );
      expect(await result).toBe(1);
    },
  );
});

describe("publish renders with the body time and refuses when it cannot read it", () => {
  it("renders the page with the body's last edit time, so an edited body changes the page", async () => {
    vi.mocked(publishPage).mockResolvedValue({
      state: "unchanged",
      pageUrl: PAGE_URL,
    });
    const { result } = run("publish");
    expect(await result).toBe(0);
    expect(renderPage).toHaveBeenLastCalledWith(CONTENT, "3459", EDITED);
  });

  it("refuses with nothing written when the body time cannot be read", async () => {
    vi.mocked(bodyEditedAt).mockResolvedValue({
      error: "gh could not read the body",
    });
    const { result, deps } = run("publish");
    expect(await result).toBe(1);
    expect(deps.stderr.mock.calls.join("")).toContain("Nothing was written");
    expect(publishPage).not.toHaveBeenCalled();
    expect(deps.fs.writeFile).not.toHaveBeenCalled();
  });
});

describe("publish validates, renders and publishes the rendered page through the ports", () => {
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
      html: "<html>page</html>",
      research: ["finding"],
    });
    expect(deps.fs.writeFile).not.toHaveBeenCalled();
  });

  it("says a page already on owner-pages and linked is unchanged", async () => {
    vi.mocked(publishPage).mockResolvedValue({
      state: "unchanged",
      pageUrl: PAGE_URL,
    });
    const { result, deps } = run("publish");
    expect(await result).toBe(0);
    expect(deps.stdout.mock.calls.join("")).toMatch(/unchanged/);
  });

  it("does not publish a file that fails validation", async () => {
    vi.mocked(parsePage).mockImplementation(() => {
      throw new PageError("refused");
    });
    const { result } = run("publish");
    expect(await result).toBe(1);
    expect(publishPage).not.toHaveBeenCalled();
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
