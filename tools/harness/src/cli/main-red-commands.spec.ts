import { beforeEach, describe, expect, it, vi } from "vitest";
import { readMainRed, type RedRun } from "../judge/index.js";
import { contextOf, REPO } from "./judge-command-support.js";
import { targetOf } from "./judge-merge-verdict.js";
import { mainRedStatusCommand } from "./main-red-commands.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  readMainRed: vi.fn(),
}));
vi.mock("./judge-merge-verdict.js", () => ({ targetOf: vi.fn() }));

const failedRun: RedRun = {
  run: {
    id: 8,
    status: "completed",
    conclusion: "failure",
    headSha: "abcdef1234567890",
    url: "https://github.com/corekraft/kore/actions/runs/8",
    attempt: 1,
  },
  reason: "failed",
};

beforeEach(() => {
  vi.mocked(targetOf).mockResolvedValue({ repo: REPO, app: false });
});

describe("harness main-red status", () => {
  it("exits 1 and names the failed run while main stays red", async () => {
    vi.mocked(readMainRed).mockResolvedValue({ ok: true, red: [failedRun] });
    const { context, stdout } = contextOf(undefined);
    expect(await mainRedStatusCommand.run(context)).toBe(1);
    expect(stdout).toHaveBeenCalledWith(
      "main is red. The check run 8 of commit abcdef1 on main failed: https://github.com/corekraft/kore/actions/runs/8. Fix it: rerun run 8 with `gh run rerun 8 --repo corekraft/kore`; or open a pull request whose body has the line `Repairs: 8` and whose full run passes on its head; or while main stays red, have a person dispatch `gh workflow run full.yml --ref main` and let it pass.\n",
    );
  });

  it("exits 0 and says main is green when no push run is red", async () => {
    vi.mocked(readMainRed).mockResolvedValue({ ok: true, red: [] });
    const { context, stdout } = contextOf(undefined);
    expect(await mainRedStatusCommand.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      "main is green: no push run of check.yml on main is red.\n",
    );
  });

  it("prints each red run as one JSON object under --json", async () => {
    vi.mocked(readMainRed).mockResolvedValue({ ok: true, red: [failedRun] });
    const { context, stdout } = contextOf(undefined, {}, true);
    expect(await mainRedStatusCommand.run(context)).toBe(1);
    expect(JSON.parse(String(stdout.mock.calls[0]?.[0]))).toEqual({
      red: true,
      runs: [
        {
          id: 8,
          commit: "abcdef1234567890",
          url: "https://github.com/corekraft/kore/actions/runs/8",
          reason: "failed",
        },
      ],
    });
  });

  it("exits 1 and names the read error when the red state cannot be read", async () => {
    vi.mocked(readMainRed).mockResolvedValue({ ok: false, error: "HTTP 503" });
    const { context, stderr } = contextOf(undefined);
    expect(await mainRedStatusCommand.run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      "main's red state cannot be read: HTTP 503. Fix the read, then rerun `harness main-red status`.\n",
    );
  });
});
