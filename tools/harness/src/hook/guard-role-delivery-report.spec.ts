import { beforeEach, describe, expect, it, vi } from "vitest";
import { isAbsolute, relative, resolve } from "node:path";
import { reportShell, unquotedReport } from "./guard-role-allow.js";
import {
  mergesPr,
  runsJudgeTool,
  withSubstitutions,
} from "./guard-role-merge.js";
import { pushesByTracking, pushesToMain } from "./guard-role-push.js";
import { takesRoute, takesWriterRoute } from "./guard-role-routes.js";
import { writes } from "./guard-role-writes.js";
import { commandOf, splitSegments } from "./guard-shell.js";
import { checkDeliveryBash } from "./guard-role-delivery.js";
import { block } from "./guard-verdict.js";

vi.mock("node:path");
vi.mock("./guard-role-allow.js");
vi.mock("./guard-role-merge.js");
vi.mock("./guard-role-push.js");
vi.mock("./guard-role-routes.js");
vi.mock("./guard-role-writes.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-role-writes.js")>()),
  writes: vi.fn(),
}));
vi.mock("./guard-shell.js");
vi.mock("./guard-verdict.js");

const ROOT = "/repo";
const HARNESS_PATH = "skills/bin/harness.mjs";

const hit = (rule: string, message: string) => ({
  action: "block" as const,
  rule,
  message,
});
const REPORT = `node ${HARNESS_PATH} session report --outcome done --summary -`;
const QUOTED = `${REPORT} <<'EOF'\nThe verdict cites \`src/a.ts:3\` and $(not run)\nEOF`;

const splitWords = (command: string) =>
  command.split(" && ").map((s) => s.split(" "));
const words = (tokens: readonly string[]) => ({
  name: tokens[0] ?? "",
  args: tokens.slice(1),
});

const judge = (command: string) =>
  checkDeliveryBash("judge", true, command, ROOT);

beforeEach(() => {
  vi.mocked(splitSegments).mockImplementation(splitWords);
  vi.mocked(commandOf).mockImplementation(words);
  vi.mocked(withSubstitutions).mockImplementation(splitWords);
  for (const check of [mergesPr, pushesToMain, takesRoute, takesWriterRoute]) {
    vi.mocked(check).mockReturnValue(false);
  }
  vi.mocked(pushesByTracking).mockReturnValue(false);
  vi.mocked(runsJudgeTool).mockReturnValue(false);
  vi.mocked(writes).mockReturnValue(false);
  vi.mocked(reportShell).mockImplementation((command) => command);
  vi.mocked(unquotedReport).mockReturnValue(undefined);
  vi.mocked(block).mockImplementation(hit);
  vi.mocked(resolve).mockImplementation((root, path) =>
    path.startsWith("/") ? path : `${root}/${path}`,
  );
  vi.mocked(isAbsolute).mockImplementation((path) => path.startsWith("/"));
  vi.mocked(relative).mockImplementation((from, to) =>
    to.startsWith(`${from}/`) ? to.slice(from.length + 1) : "../outside",
  );
});

describe("checkDeliveryBash: a reporting role's quoted session report (#2835)", () => {
  it("allows the judge's quoted session report, reading the shell outside its body", () => {
    vi.mocked(reportShell).mockReturnValue(REPORT);

    expect(judge(QUOTED)).toBeNull();
    expect(reportShell).toHaveBeenCalledWith(QUOTED);
    expect(splitSegments).toHaveBeenCalledWith(REPORT);
  });

  it("reads a judge's quoted report body as data, so a ../ or /tmp path in it is not a write", () => {
    const body = `${REPORT} <<'EOF'\nsee ../x and /tmp/x\nEOF`;
    vi.mocked(reportShell).mockReturnValue(REPORT);

    expect(judge(body)).toBeNull();
    expect(reportShell).toHaveBeenCalledWith(body);
  });

  it("holds a substitution outside a quoted report's body to the writer's checks, which do not refuse it", () => {
    vi.mocked(reportShell).mockReturnValue(`${REPORT} $(id)`);

    expect(judge(QUOTED)).toBeNull();
  });

  it("refuses a write outside the worktree that the shell outside a quoted report still holds", () => {
    vi.mocked(reportShell).mockReturnValue(`${REPORT} && tee ../out`);
    vi.mocked(writes).mockImplementation((segment) => segment[0] === "tee");

    expect(judge(QUOTED)).toMatchObject({ rule: "role-worktree" });
  });

  it("refuses an unquoted judge session report with the quoted form to retype (#2736)", () => {
    const command = `${REPORT} <<EOF\n$(id)\nEOF`;
    const hint = hit("unquoted-heredoc-tag", `${REPORT} <<EOF is unquoted`);
    vi.mocked(unquotedReport).mockReturnValue(hint);

    expect(judge(command)).toEqual(hint);
    expect(unquotedReport).toHaveBeenCalledWith(
      command,
      expect.arrayContaining(["session report"]),
    );
    expect(reportShell).not.toHaveBeenCalled();
  });

  it("neither reads a writer's quoted heredoc as a report nor checks it for the unquoted-tag hint", () => {
    expect(checkDeliveryBash("writer", false, QUOTED, ROOT)).toBeNull();
    expect(unquotedReport).not.toHaveBeenCalled();
    expect(reportShell).not.toHaveBeenCalled();
  });

  it("lists `session report` for the judge, whose report is its own", () => {
    vi.mocked(unquotedReport).mockClear();
    judge(REPORT);

    expect(vi.mocked(unquotedReport).mock.calls[0]?.[1]).toContain(
      "session report",
    );
  });
});
