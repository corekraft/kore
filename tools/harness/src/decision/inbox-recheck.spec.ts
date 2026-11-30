import { beforeEach, describe, expect, it, vi } from "vitest";
import { readResume, ResumeError, type ResumePorts } from "../plan/index.js";
import type { Runner } from "../runtime/index.js";
import {
  briefRecheck,
  heldLines,
  mainHeadOf,
  researcherOf,
  type HeldBrief,
} from "./inbox-recheck.js";

vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../plan/index.js")>()),
  readResume: vi.fn(),
}));

const REPO = "corekraft/kore";
const CWD = "/repo";
const CHECKED = "a".repeat(40);
const MAIN = "b".repeat(40);

const run = vi.fn<Runner["run"]>();
const runner: Runner = { run };

const COMMENTS = [{ id: 77, body: "## Resume\n<!-- plan-resume:state -->" }];

beforeEach(() => {
  run.mockReset();
  vi.mocked(readResume).mockReset();
});

function resumeOf(sender?: {
  command: string;
  session?: { role: string; name: string };
}) {
  return {
    id: 77,
    ...(sender === undefined ? {} : { sender }),
    checkedAgainst: CHECKED,
    state: "the state",
  };
}

describe("researcherOf names the researcher a Resume comment's sender line names", () => {
  it("names the role and the name of the session that wrote the Resume comment", () => {
    const resume = resumeOf({
      command: "plan resume write",
      session: { role: "researcher", name: "ada" },
    });

    expect(researcherOf(resume)).toBe("researcher ada");
  });

  it("says no researcher is named when the sender line names no session", () => {
    expect(researcherOf(resumeOf({ command: "plan resume write" }))).toBe(
      "no researcher named on its Resume comment",
    );
    expect(researcherOf(resumeOf())).toBe(
      "no researcher named on its Resume comment",
    );
  });
});

describe("briefRecheck holds a brief whose Resume state is stale against main", () => {
  it("holds a stale brief, naming its issue, its researcher and both commits", async () => {
    vi.mocked(readResume).mockResolvedValue({
      resume: resumeOf({
        command: "plan resume write",
        session: { role: "researcher", name: "ada" },
      }),
      main: MAIN,
      recheck: true,
    });

    await expect(briefRecheck(2300, COMMENTS, MAIN)).resolves.toEqual({
      ok: true,
      value: {
        issue: 2300,
        researcher: "researcher ada",
        checkedAgainst: CHECKED,
        main: MAIN,
      },
    });
  });

  it("lists a current brief: it holds nothing when its state was checked against main", async () => {
    vi.mocked(readResume).mockResolvedValue({
      resume: resumeOf(),
      main: CHECKED,
      recheck: false,
    });

    await expect(briefRecheck(2300, COMMENTS, CHECKED)).resolves.toEqual({
      ok: true,
      value: undefined,
    });
  });

  it("lists a brief with no Resume comment, since there is no state to be stale", async () => {
    vi.mocked(readResume).mockResolvedValue(undefined);

    await expect(briefRecheck(2300, [], MAIN)).resolves.toEqual({
      ok: true,
      value: undefined,
    });
  });

  it("refuses, naming the brief, when its Resume comment cannot be read", async () => {
    vi.mocked(readResume).mockRejectedValue(
      new ResumeError(
        'The Resume comment 77 cannot be read: its "Checked against main:" line is missing. Rewrite it with `harness plan resume write --issue <n>`, which replaces it in place.',
      ),
    );

    const checked = await briefRecheck(2300, COMMENTS, MAIN);

    expect(checked.ok).toBe(false);
    expect(checked).toMatchObject({
      error: expect.stringMatching(
        /^Brief #2300: its Resume state cannot be read\. .*replaces it in place\.$/,
      ),
    });
  });

  it("rethrows an error that is not a Resume refusal", async () => {
    vi.mocked(readResume).mockRejectedValue(new Error("disk full"));

    await expect(briefRecheck(2300, COMMENTS, MAIN)).rejects.toThrow(
      "disk full",
    );
  });

  it("gives readResume read-only ports: a write is refused and never posted", async () => {
    vi.mocked(readResume).mockResolvedValue(undefined);

    await briefRecheck(2300, COMMENTS, MAIN);

    const ports = vi.mocked(readResume).mock.calls[0]?.[0] as ResumePorts;
    await expect(ports.post("body")).rejects.toThrow(
      "The decision inbox reads a brief's Resume state and never writes it",
    );
    await expect(ports.update(77, "body")).rejects.toThrow("never writes it");
  });
});

describe("mainHeadOf reads main's head commit with gh", () => {
  it("returns the commit SHA gh api prints for main", async () => {
    run.mockResolvedValue({ stdout: `${MAIN}\n`, stderr: "", code: 0 });

    await expect(mainHeadOf(runner, REPO, CWD)).resolves.toEqual({
      ok: true,
      value: MAIN,
    });
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["api", "repos/corekraft/kore/commits/main", "--jq", ".sha"],
      { cwd: CWD },
    );
  });

  it("refuses, naming the fix, when gh fails", async () => {
    run.mockResolvedValue({ stdout: "", stderr: "HTTP 401", code: 1 });

    const checked = await mainHeadOf(runner, REPO, CWD);

    expect(checked).toMatchObject({ ok: false });
    expect(checked).toMatchObject({
      error: expect.stringContaining("HTTP 401"),
    });
    expect(checked).toMatchObject({
      error: expect.stringContaining("gh auth status"),
    });
  });

  it("refuses output that is not a commit SHA, so nothing is checked against it", async () => {
    run.mockResolvedValue({ stdout: "not-a-sha\n", stderr: "", code: 0 });

    const checked = await mainHeadOf(runner, REPO, CWD);

    expect(checked).toMatchObject({ ok: false });
    expect(checked).toMatchObject({
      error: expect.stringContaining("not a commit SHA"),
    });
  });
});

describe("heldLines prints the held briefs the inbox does not list", () => {
  const HELD: HeldBrief = {
    issue: 2300,
    researcher: "researcher ada",
    checkedAgainst: CHECKED,
    main: MAIN,
  };

  it("prints nothing when no brief is held", () => {
    expect(heldLines([])).toBe("");
  });

  it("prints a header and one line that names the issue, the researcher and the refresh command", () => {
    expect(heldLines([HELD])).toBe(
      [
        "Held for re-check, not listed until a researcher refreshes it:",
        `- #2300: researcher ada, checked against main ${CHECKED}, main is now ${MAIN}. The researcher re-checks it against main and runs \`harness plan resume write --issue 2300\`, which brings it back into the list.`,
        "",
      ].join("\n"),
    );
  });

  it("prints one line per held brief, in the order given", () => {
    const second = { ...HELD, issue: 2310, researcher: "researcher bo" };

    const lines = heldLines([HELD, second]).split("\n");

    expect(lines[1]).toMatch(/^- #2300: researcher ada,/);
    expect(lines[2]).toMatch(/^- #2310: researcher bo,/);
  });
});
