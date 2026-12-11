import { describe, expect, it, vi } from "vitest";
import { parseCandidates } from "../judge/index.js";
import type { CliDeps } from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import { terminalsFor } from "../session/index.js";
import { queuePorts } from "./judge-queue-ports.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  parseCandidates: vi.fn(),
}));
vi.mock("../sender/index.js", () => ({ signedBody: vi.fn() }));
vi.mock("../session/index.js", () => ({
  terminalsFor: vi.fn(),
  hcMessage: vi.fn(
    (error: { error: { message: string } }) => error.error.message,
  ),
}));

const ROOT = "/repo";
const UNDERCURRENT = "corekraft/undercurrent";
const HEAD = "a".repeat(40);
const ENV = { KORE_ROLE: "judge", KORE_AGENT: "judge-test" };

function depsWith(stdout: string, env: Record<string, string> = ENV) {
  const run = vi.fn(
    (_command: string, _args: string[], _options: { cwd: string }) =>
      Promise.resolve({ code: 0, stdout, stderr: "" }),
  );
  return {
    run,
    deps: { runner: { run }, env } as unknown as Pick<
      CliDeps,
      "runner" | "env"
    >,
  };
}

describe("the queue reads only the number and head of each judge-ready pull request", () => {
  it("lists the pull requests with the label, asking gh for no body or comments", async () => {
    const { deps, run } = depsWith("[]");
    vi.mocked(parseCandidates).mockReturnValue([]);

    await queuePorts(deps, ROOT).openHeads(UNDERCURRENT);

    const args = run.mock.calls[0]?.[1].join(" ") ?? "";
    expect(args).toContain(`--repo ${UNDERCURRENT} --label judge-ready`);
    expect(args).toContain("--json number,headRefOid");
    expect(args).not.toMatch(/body|comments/);
  });

  it("refuses a listing the candidate parser cannot read, and names the repository", async () => {
    const { deps } = depsWith("no pull requests");
    vi.mocked(parseCandidates).mockReturnValue(undefined);

    await expect(
      queuePorts(deps, ROOT).openHeads(UNDERCURRENT),
    ).rejects.toThrow(
      `gh returned unreadable pull requests for ${UNDERCURRENT}`,
    );
  });
});

describe("the queue posts each hold as the body that the sender line signs", () => {
  it("posts the signed body on the pull request it names", async () => {
    const { deps, run } = depsWith("");
    vi.mocked(signedBody).mockReturnValue({ body: "signed hold" });

    await queuePorts(deps, ROOT).postHold(
      { repo: UNDERCURRENT, number: 3, head: HEAD },
      "Hold on head x.",
    );

    expect(signedBody).toHaveBeenCalledWith(
      ENV,
      "judge queue",
      "Hold on head x.",
    );
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["pr", "comment", "3", "--repo", UNDERCURRENT, "--body", "signed hold"],
      { cwd: ROOT },
    );
  });

  it("posts nothing when the sender line refuses, and names the refusal", async () => {
    const { deps, run } = depsWith("");
    vi.mocked(signedBody).mockReturnValue({
      error:
        "KORE_AGENT is not set, so the sender line cannot name the session.",
    });

    await expect(
      queuePorts(deps, ROOT).postHold(
        { repo: UNDERCURRENT, number: 3, head: HEAD },
        "Hold on head x.",
      ),
    ).rejects.toThrow("KORE_AGENT is not set");
    expect(run).not.toHaveBeenCalled();
  });
});

describe("the queue reads the comments of a pull request and the live judge sessions", () => {
  it("returns the body of each comment on the named pull request", async () => {
    const { deps } = depsWith(
      JSON.stringify({ comments: [{ body: "first" }, { body: "second" }] }),
    );

    const bodies = await queuePorts(deps, ROOT).commentBodies({
      repo: UNDERCURRENT,
      number: 3,
      head: HEAD,
    });

    expect(bodies).toEqual(["first", "second"]);
  });

  it("counts only the live sessions with the judge role", async () => {
    const list = vi.fn(() =>
      Promise.resolve([
        { state: "live" },
        { state: "finished" },
        { state: "live" },
      ]),
    );
    vi.mocked(terminalsFor).mockReturnValue({ list } as never);
    const { deps } = depsWith("");

    expect(await queuePorts(deps, ROOT).liveJudges()).toBe(2);
    expect(list).toHaveBeenCalledWith({ labels: { role: "judge" } });
  });

  it("refuses when the terminal list fails, and names the cause", async () => {
    vi.mocked(terminalsFor).mockReturnValue({
      list: vi.fn(() =>
        Promise.resolve({ error: { message: "hc is not running" } }),
      ),
    } as never);
    const { deps } = depsWith("");

    await expect(queuePorts(deps, ROOT).liveJudges()).rejects.toThrow(
      "hc is not running",
    );
  });
});
