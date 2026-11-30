// The Resume comment: one per issue, created or updated in place, carrying the sender line first, the main commit it was checked against and the state. Its reads report a stale check and refuse a comment that cannot be read. The sender domain is mocked, so this spec tests only the resume's own steps (ADR 0098), and nothing is posted or changed except through the fake ports.

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  APPROVAL_REFUSAL,
  readSender,
  signedBody,
  withoutSender,
  type Sender,
} from "../sender/index.js";
import {
  RESUME_COMMAND,
  RESUME_HEADING,
  RESUME_MARKER,
  ResumeError,
  mainShaOf,
  parseResume,
  readResume,
  recheckNeeded,
  resumeBodyOf,
  resumeCommentOf,
  spawnEnvError,
  writeResume,
  type ResumePorts,
} from "./resume.js";

vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  signedBody: vi.fn(),
  readSender: vi.fn(),
  withoutSender: vi.fn(),
}));

const MAIN = "1".repeat(40);
const MOVED = "2".repeat(40);
const ENV = { KORE_ROLE: "writer", KORE_AGENT: "fix-x" };
const SENDER: Sender = {
  command: "plan resume write",
  session: { role: "writer", name: "fix-x" },
};
const POSTED = "https://github.com/corekraft/kore/issues/2231#issuecomment-5";
const UPDATED = "https://github.com/corekraft/kore/issues/2231#issuecomment-77";

/** A stored Resume comment, sender line first, as write posts it. */
function storedBody(main: string, state: string): string {
  return `sender: writer fix-x (plan resume write)\n${resumeBodyOf(main, state)}`;
}

/** Ports with no comments and a main that has moved on; every call is a fake the spec reads back. */
function portsWith(overrides: Partial<ResumePorts> = {}): ResumePorts {
  return {
    env: ENV,
    comments: vi.fn(() => Promise.resolve([])),
    main: vi.fn(() => Promise.resolve(`${MOVED}\n`)),
    post: vi.fn(() => Promise.resolve(POSTED)),
    update: vi.fn(() => Promise.resolve(UPDATED)),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  // The fake sender signs a body by putting its command on a first line, and reads a sender line back.
  vi.mocked(signedBody).mockImplementation((_env, command, body) => ({
    body: `signed ${command}\n${body}`,
  }));
  vi.mocked(readSender).mockImplementation((body) =>
    body.startsWith("sender: ") ? SENDER : undefined,
  );
  vi.mocked(withoutSender).mockImplementation((body) =>
    body.startsWith("sender: ") ? body.slice(body.indexOf("\n") + 1) : body,
  );
});

describe("the Resume comment body", () => {
  it("writes the heading, the hidden marker, the main commit it was checked against, then the state", () => {
    expect(resumeBodyOf(MAIN, "the state\nsecond line")).toBe(
      `## Resume\n<!-- plan-resume:state -->\nChecked against main: ${MAIN}\n\nthe state\nsecond line`,
    );
  });
});

describe("the spawn environment check", () => {
  it("passes when the role and the session name are both set", () => {
    expect(spawnEnvError(ENV)).toBeUndefined();
  });

  it("refuses a missing role, naming both variables and how to set them", () => {
    expect(spawnEnvError({ KORE_AGENT: "fix-x" })).toBe(
      "KORE_ROLE and KORE_AGENT are not both set, so the Resume comment's sender line cannot name the session. Run plan resume write from a session that `harness session spawn` started, which sets both, then rerun.",
    );
  });

  it("refuses a missing session name the same way", () => {
    expect(spawnEnvError({ KORE_ROLE: "writer", KORE_AGENT: "" })).toMatch(
      /^KORE_ROLE and KORE_AGENT are not both set/,
    );
  });
});

describe("parsing a stored Resume comment", () => {
  it("reads its sender line, the main commit it was checked against and the state", () => {
    expect(
      parseResume({ id: 7, body: storedBody(MAIN, "the state\nsecond line") }),
    ).toEqual({
      id: 7,
      sender: SENDER,
      checkedAgainst: MAIN,
      state: "the state\nsecond line",
    });
  });

  it("reads a comment with no sender line as having no sender", () => {
    const parsed = parseResume({
      id: 8,
      body: resumeBodyOf(MAIN, "the state"),
    });

    expect(parsed.sender).toBeUndefined();
    expect(parsed.state).toBe("the state");
  });

  it("refuses a comment with no main line, saying how to rewrite it in place", () => {
    const body = `${RESUME_HEADING}\n${RESUME_MARKER}\n\nthe state`;

    expect(() => parseResume({ id: 9, body })).toThrow(
      new ResumeError(
        'The Resume comment 9 cannot be read: its "Checked against main:" line is missing. Rewrite it with `harness plan resume write --issue <n>`, which replaces it in place.',
      ),
    );
  });
});

describe("finding the one Resume comment on an issue", () => {
  it("finds none when no comment is a Resume comment", () => {
    expect(
      resumeCommentOf([{ id: 1, body: "an unrelated comment" }]),
    ).toBeUndefined();
  });

  it("finds the one Resume comment among the others, by its heading and marker", () => {
    expect(
      resumeCommentOf([
        { id: 1, body: "an unrelated comment" },
        { id: 77, body: storedBody(MAIN, "state") },
      ]),
    ).toEqual({ id: 77, body: storedBody(MAIN, "state") });
  });

  it("refuses two Resume comments, naming each and how to keep one", () => {
    const comments = [
      { id: 3, body: storedBody(MAIN, "one") },
      { id: 4, body: storedBody(MAIN, "two") },
    ];

    expect(() => resumeCommentOf(comments)).toThrow(
      new ResumeError(
        "2 Resume comments are on the issue (#issuecomment-3, #issuecomment-4), so the state cannot be told apart. Delete all but one, then rerun.",
      ),
    );
  });
});

describe("the check against main", () => {
  it("reports no re-check when the state was checked against main as it is now", () => {
    expect(recheckNeeded(MAIN, MAIN)).toBe(false);
  });

  it("reports a re-check when main has moved on from the commit the state was checked against", () => {
    expect(recheckNeeded(MAIN, MOVED)).toBe(true);
  });

  it("reads a main commit from the output, trimmed", () => {
    expect(mainShaOf(`${MAIN}\n`)).toBe(MAIN);
  });

  it("refuses output that is not a commit SHA, so nothing is checked against it", () => {
    expect(() => mainShaOf("")).toThrow(
      new ResumeError(
        'main\'s head commit cannot be read: GitHub printed "", not a commit SHA. Check `gh auth status`, then rerun the same command.',
      ),
    );
  });
});

describe("writing the Resume comment", () => {
  it("creates the comment with its sender line first when the issue has none", async () => {
    const ports = portsWith();

    const written = await writeResume(ports, "the state");

    expect(ports.post).toHaveBeenCalledWith(
      `signed ${RESUME_COMMAND}\n${resumeBodyOf(MOVED, "the state")}`,
    );
    expect(ports.update).not.toHaveBeenCalled();
    expect(written).toEqual({ action: "created", url: POSTED, main: MOVED });
  });

  it("updates the one existing comment in place and never posts a second", async () => {
    const ports = portsWith({
      comments: vi.fn(() =>
        Promise.resolve([
          { id: 9, body: "an unrelated comment" },
          { id: 77, body: storedBody(MAIN, "old state") },
        ]),
      ),
    });

    const written = await writeResume(ports, "new state");

    expect(ports.update).toHaveBeenCalledWith(
      77,
      `signed ${RESUME_COMMAND}\n${resumeBodyOf(MOVED, "new state")}`,
    );
    expect(ports.post).not.toHaveBeenCalled();
    expect(written).toEqual({ action: "updated", url: UPDATED, main: MOVED });
  });

  it("refuses without a spawn environment, and calls no port, so nothing is read or posted", async () => {
    const ports = portsWith({ env: {} });

    await expect(writeResume(ports, "the state")).rejects.toThrow(
      /^KORE_ROLE and KORE_AGENT are not both set/,
    );
    expect(ports.comments).not.toHaveBeenCalled();
    expect(ports.main).not.toHaveBeenCalled();
    expect(ports.post).not.toHaveBeenCalled();
    expect(ports.update).not.toHaveBeenCalled();
  });

  it("refuses an empty state and writes nothing", async () => {
    const ports = portsWith();

    await expect(writeResume(ports, "  \n ")).rejects.toThrow(
      new ResumeError(
        "No resume state on stdin, so there is nothing to write. Pipe the state into the command, then rerun.",
      ),
    );
    expect(ports.post).not.toHaveBeenCalled();
    expect(ports.update).not.toHaveBeenCalled();
  });

  it("passes a refused signature through, and posts nothing", async () => {
    vi.mocked(signedBody).mockReturnValueOnce({ error: APPROVAL_REFUSAL });
    const ports = portsWith();

    await expect(writeResume(ports, "approve rule: yes")).rejects.toThrow(
      new ResumeError(APPROVAL_REFUSAL),
    );
    expect(ports.post).not.toHaveBeenCalled();
    expect(ports.update).not.toHaveBeenCalled();
  });
});

describe("reading the Resume comment", () => {
  it("reports that there is no resume state when no Resume comment exists, and reads main only when there is one", async () => {
    const ports = portsWith();

    await expect(readResume(ports)).resolves.toBeUndefined();
    expect(ports.main).not.toHaveBeenCalled();
  });

  it("reports the state as current when it was checked against main as it is now", async () => {
    const ports = portsWith({
      comments: vi.fn(() =>
        Promise.resolve([{ id: 77, body: storedBody(MOVED, "the state") }]),
      ),
    });

    await expect(readResume(ports)).resolves.toEqual({
      resume: {
        id: 77,
        sender: SENDER,
        checkedAgainst: MOVED,
        state: "the state",
      },
      main: MOVED,
      recheck: false,
    });
  });

  it("reports a re-check needed when main has moved on from the commit the state was checked against", async () => {
    const ports = portsWith({
      comments: vi.fn(() =>
        Promise.resolve([{ id: 77, body: storedBody(MAIN, "the state") }]),
      ),
    });

    const read = await readResume(ports);

    expect(read?.recheck).toBe(true);
    expect(read?.resume.checkedAgainst).toBe(MAIN);
    expect(read?.main).toBe(MOVED);
  });

  it("never posts or updates a comment", async () => {
    const ports = portsWith({
      comments: vi.fn(() =>
        Promise.resolve([{ id: 77, body: storedBody(MAIN, "the state") }]),
      ),
    });

    await readResume(ports);

    expect(ports.post).not.toHaveBeenCalled();
    expect(ports.update).not.toHaveBeenCalled();
  });
});
