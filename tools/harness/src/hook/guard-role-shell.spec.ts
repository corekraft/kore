import { beforeEach, describe, expect, it, vi } from "vitest";
import { readMayRun } from "./guard-role-allow.js";
import { spawnsReader } from "./guard-role-consult.js";
import { shellOutsideBodies, unquotedOpener } from "./guard-heredoc.js";
import { unquotedTag } from "./guard-heredoc-tag.js";
import {
  notifiesFinish,
  notRead,
  readOnly,
  sendsToPane,
  setsEnvironment,
  useNotify,
  writes,
} from "./guard-role-writes.js";
import { splitSegments } from "./guard-shell.js";
import { checkReadOnlyBash } from "./guard-role-shell.js";

vi.mock("./guard-role-allow.js");
vi.mock("./guard-role-consult.js");
vi.mock("./guard-heredoc.js");
vi.mock("./guard-heredoc-tag.js");
vi.mock("./guard-role-writes.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-role-writes.js")>()),
  notifiesFinish: vi.fn(),
  notRead: vi.fn(),
  readOnly: vi.fn(),
  sendsToPane: vi.fn(),
  setsEnvironment: vi.fn(),
  useNotify: vi.fn(),
  writes: vi.fn(),
}));
vi.mock("./guard-shell.js");

/** A block finding, as the verdict helpers build one. */
const hit = (rule: string, message: string) => ({
  action: "block" as const,
  rule,
  message,
});

/** Fake shell: segments split on `&&`, words on spaces. */
const splitWords = (command: string) =>
  command.split(" && ").map((s) => s.split(" "));

const bash = checkReadOnlyBash;

beforeEach(() => {
  vi.mocked(shellOutsideBodies).mockImplementation((command) => command);
  vi.mocked(unquotedOpener).mockReturnValue(undefined);
  vi.mocked(unquotedTag).mockImplementation((command, tag) =>
    hit("role-read-only", `${command} <<${tag} needs its tag quoted`),
  );
  vi.mocked(splitSegments).mockImplementation(splitWords);
  vi.mocked(readMayRun).mockReturnValue(true);
  vi.mocked(notifiesFinish).mockReturnValue(false);
  vi.mocked(sendsToPane).mockReturnValue(false);
  vi.mocked(setsEnvironment).mockReturnValue(false);
  vi.mocked(writes).mockReturnValue(false);
  vi.mocked(spawnsReader).mockReturnValue(false);
  vi.mocked(notRead).mockImplementation((what) =>
    hit("role-read-only", `${what} is refused`),
  );
  vi.mocked(readOnly).mockImplementation((what) =>
    hit("role-read-only", `${what} changes files`),
  );
  vi.mocked(useNotify).mockImplementation((what) =>
    hit("role-read-only", `${what} types into a pane`),
  );
});

describe("checkReadOnlyBash: what a read-only role's shell refuses", () => {
  it("refuses a command substitution", () => {
    expect(bash("reader", "echo $(ls)")).toMatchObject({
      rule: "role-read-only",
    });
  });

  it("reads the shell without a quoted heredoc's body", () => {
    vi.mocked(shellOutsideBodies).mockReturnValue("cat");
    bash("reader", "cat <<'EOF'\n$(x)\nEOF");
    expect(splitSegments).toHaveBeenCalledWith("cat");
  });

  it("refuses a segment that sets a variable or changes shell state", () => {
    vi.mocked(setsEnvironment).mockReturnValue(true);

    expect(bash("reader", "KORE_ROOT=/x cat f")).toMatchObject({
      rule: "role-read-only",
    });
  });

  it("points a spawned role's raw pane input at the finish notice", () => {
    vi.mocked(sendsToPane).mockReturnValue(true);

    expect(bash("reader", "herdr pane send-text w3:p1 x")).toMatchObject({
      message: expect.stringContaining("types into a pane"),
    });
  });

  it("refuses a write in the shell", () => {
    vi.mocked(writes).mockReturnValue(true);

    expect(bash("reader", "tee out")).toMatchObject({
      rule: "role-read-only",
      message: expect.stringContaining("changes files"),
    });
  });
});

describe("checkReadOnlyBash: an unquoted heredoc tag on a report or a decision post", () => {
  const REPORT = "node skills/bin/harness.mjs session report --summary -";
  const BRIEF = "node skills/bin/harness.mjs decision post brief";

  it("refuses an unquoted report with the quoted-tag refusal, before the substitution check", () => {
    vi.mocked(unquotedOpener).mockReturnValue({
      harness: "session report",
      command: REPORT,
      tag: "EOF",
    });

    expect(bash("reader", `${REPORT} <<EOF\n$(id)\nEOF`)).toEqual(
      hit("role-read-only", `${REPORT} <<EOF needs its tag quoted`),
    );
    expect(unquotedTag).toHaveBeenCalledWith(REPORT, "EOF");
    expect(notRead).not.toHaveBeenCalled();
  });

  it("refuses an unquoted decision post only from a role that may post one", () => {
    vi.mocked(unquotedOpener).mockReturnValue({
      harness: "decision post",
      command: BRIEF,
      tag: "EOF",
    });
    vi.mocked(readMayRun).mockReturnValue(false);

    bash("reader", `${BRIEF} <<EOF\nx\nEOF`);
    expect(unquotedTag).not.toHaveBeenCalled();

    bash("researcher", `${BRIEF} <<EOF\nx\nEOF`);
    expect(unquotedTag).toHaveBeenCalledWith(BRIEF, "EOF");
  });

  it("leaves a command the opener parser does not name to the other checks", () => {
    expect(bash("reader", `${REPORT} <<'EOF'\nx\nEOF`)).toBeNull();
    expect(unquotedTag).not.toHaveBeenCalled();
  });
});

describe("checkReadOnlyBash: a read-only role's allowlist", () => {
  it("refuses a command the read allowlist does not name, without saying it changes files", () => {
    vi.mocked(readMayRun).mockReturnValue(false);

    expect(bash("reader", "git merge-base a b")).toMatchObject({
      rule: "role-read-only",
      message: expect.stringContaining(
        "`git merge-base a b`, which is not a known read-only command,",
      ),
    });
    expect(bash("reader", "git merge-base a b")).toMatchObject({
      message: expect.not.stringContaining("changes files"),
    });
  });

  it("passes a command the read allowlist names", () => {
    expect(bash("reader", "cat docs/index.md")).toBeNull();
  });

  it("gives the reader the read-only harness commands, with none that files or records", () => {
    bash("reader", "node skills/bin/harness.mjs idea list");

    const [readerCall] = vi.mocked(readMayRun).mock.calls;
    expect(readerCall?.[1]).toContain("idea list");
    expect(readerCall?.[1]).not.toContain("idea new");
  });

  it("lets a spawned role finish with its one notice, which no allowlist names", () => {
    vi.mocked(readMayRun).mockReturnValue(false);
    vi.mocked(notifiesFinish).mockReturnValue(true);

    expect(
      bash(
        "reader",
        "node skills/bin/harness.mjs session notify w3:p1 --outcome done",
      ),
    ).toBeNull();
  });
});

describe("checkReadOnlyBash: the factory roles (idea 0090)", () => {
  it("keeps the advisor's decision tool on its harness list, and no other role's", () => {
    bash("advisor", "node skills/bin/harness.mjs decision make");
    bash("answerer", "node skills/bin/harness.mjs decision make");

    const [advisorCall, answererCall] = vi.mocked(readMayRun).mock.calls;
    expect(advisorCall?.[1]).toContain("decision make");
    expect(answererCall?.[1]).not.toContain("decision make");
  });

  it.each(["advisor", "answerer", "evidence-freshness"])(
    "lets %s spawn a reader, though no read allowlist names the spawn",
    (role) => {
      vi.mocked(readMayRun).mockReturnValue(false);
      vi.mocked(spawnsReader).mockReturnValue(true);

      expect(
        bash(
          role,
          "node skills/bin/harness.mjs session spawn --role reader --name x",
        ),
      ).toBeNull();
    },
  );

  it("gives a consulting role session wait, to collect its reader", () => {
    bash("evidence-freshness", "node skills/bin/harness.mjs session wait x");

    expect(vi.mocked(readMayRun).mock.calls.at(-1)?.[1]).toContain(
      "session wait",
    );
  });

  it.each(["reader", "griller", "release-gate", "orchestrator"])(
    "refuses a reader spawn from %s, which consults no reader",
    (role) => {
      vi.mocked(readMayRun).mockReturnValue(false);
      vi.mocked(spawnsReader).mockReturnValue(true);

      expect(
        bash(
          role,
          "node skills/bin/harness.mjs session spawn --role reader --name x",
        ),
      ).toMatchObject({ rule: "role-read-only" });
    },
  );

  it("gives a role that consults no reader no session wait", () => {
    bash("goal-check", "node skills/bin/harness.mjs session wait x");

    expect(vi.mocked(readMayRun).mock.calls.at(-1)?.[1]).not.toContain(
      "session wait",
    );
  });
});

describe("checkReadOnlyBash: the decision-brief roles may post through decision post", () => {
  const lastHarnessList = () =>
    vi.mocked(readMayRun).mock.calls.at(-1)?.[1] ?? [];

  it.each(["researcher", "challenger"])(
    "lets %s read the decision post command in its harness list",
    (role) => {
      bash(role, "node skills/bin/harness.mjs decision post brief");

      expect(lastHarnessList()).toContain("decision post");
    },
  );

  it.each(["reader", "principles-review", "judgment"])(
    "keeps decision post out of %s's harness list",
    (role) => {
      bash(role, "node skills/bin/harness.mjs decision post brief");

      expect(lastHarnessList()).not.toContain("decision post");
    },
  );
});
