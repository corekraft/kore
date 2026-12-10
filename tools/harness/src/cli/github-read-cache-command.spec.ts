import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError, environments, readOverlay } from "../flag/index.js";
import { pollReadCache, readCachePath } from "../ledger/index.js";
import { mainRoot, readRepository } from "../runtime/index.js";
import { fakeContext, NOW } from "./command-support.js";
import { root } from "./flag-command-helpers.js";
import { pollReadCacheCommand } from "./github-read-cache-command.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  pollReadCache: vi.fn(),
  readCachePath: vi.fn(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  mainRoot: vi.fn(),
  readRepository: vi.fn(),
}));
vi.mock("./flag-command-helpers.js", () => ({ root: vi.fn() }));

const PATH = "/main/.kore/state/github-read-cache.json";

const cache = {
  polledAt: NOW,
  repo: "corekraft/kore",
  pulls: [
    {
      number: 7,
      head: "abc123",
      mergeable: "MERGEABLE",
      reviewDecision: null,
      checks: "SUCCESS",
      labels: [],
    },
  ],
  readyIssues: [],
};

function flagSetTo(on: boolean): void {
  vi.mocked(environments).mockResolvedValue(["local"]);
  vi.mocked(readOverlay).mockResolvedValue({
    environment: "local",
    path: "infra/environments/local/environment.yaml",
    text: "",
    features: { "github-read-cache": on },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(root).mockResolvedValue("/repo");
  vi.mocked(mainRoot).mockResolvedValue("/main");
  vi.mocked(readCachePath).mockReturnValue(PATH);
  vi.mocked(readRepository).mockReturnValue({ ok: true, value: undefined });
});

describe("poll-read-cache while github-read-cache is off", () => {
  it("does nothing, reads nothing, and says why", async () => {
    flagSetTo(false);
    const { context, out } = fakeContext();

    expect(await pollReadCacheCommand.run(context)).toBe(0);
    expect(pollReadCache).not.toHaveBeenCalled();
    expect(out()).toMatch(/github-read-cache is off/);
  });
});

describe("poll-read-cache while github-read-cache is on", () => {
  it("polls once, and says when it read and what it holds", async () => {
    flagSetTo(true);
    vi.mocked(pollReadCache).mockResolvedValue({ ok: true, cache });
    const { context, out } = fakeContext();

    expect(await pollReadCacheCommand.run(context)).toBe(0);
    expect(pollReadCache).toHaveBeenCalledWith(
      expect.objectContaining({ repo: "corekraft/kore", path: PATH }),
    );
    expect(out()).toContain(
      `polled GitHub at ${NOW}: 1 open pull request(s) and 0 ready issue(s)`,
    );
  });

  it("prints the same answer as one JSON object with --json", async () => {
    flagSetTo(true);
    vi.mocked(pollReadCache).mockResolvedValue({ ok: true, cache });
    const { context, out } = fakeContext({ json: true });

    await pollReadCacheCommand.run(context);

    expect(JSON.parse(out())).toMatchObject({ pulls: 1, readyIssues: 0 });
  });

  it("exits 1 with the flag error, and polls nothing, when the overlay cannot be read", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockRejectedValue(new FlagError("bad overlay."));
    const { context, err } = fakeContext();

    expect(await pollReadCacheCommand.run(context)).toBe(1);
    expect(err()).toBe("bad overlay.\n");
    expect(pollReadCache).not.toHaveBeenCalled();
  });

  it("exits 1 and prints the poll's reason when the poll fails", async () => {
    flagSetTo(true);
    const message = "gh read of open pull requests failed: boom.";
    vi.mocked(pollReadCache).mockResolvedValue({ ok: false, message });
    const { context, err } = fakeContext();

    expect(await pollReadCacheCommand.run(context)).toBe(1);
    expect(err()).toBe(`${message}\n`);
  });

  it("refuses a --repo that is not owner/name, and reads nothing", async () => {
    flagSetTo(true);
    const error = "--repo takes owner/name, such as corekraft/kore.";
    vi.mocked(readRepository).mockReturnValue({ ok: false, error });
    const { context, err } = fakeContext({ options: { repo: "kore" } });

    expect(await pollReadCacheCommand.run(context)).toBe(2);
    expect(pollReadCache).not.toHaveBeenCalled();
    expect(err()).toBe(`${error}\n`);
  });

  it("exits 1 and names KORE_ROOT when no main checkout can be found", async () => {
    flagSetTo(true);
    vi.mocked(mainRoot).mockResolvedValue(undefined);
    const { context, err } = fakeContext();

    expect(await pollReadCacheCommand.run(context)).toBe(1);
    expect(pollReadCache).not.toHaveBeenCalled();
    expect(err()).toMatch(/KORE_ROOT/);
  });
});
