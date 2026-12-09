import { beforeEach, describe, expect, it, vi } from "vitest";
import { isAbsolute, relative, resolve } from "node:path";
import { commandOf, splitSegments } from "./guard-shell.js";
import { writes } from "./guard-role-writes.js";
import { judgingSegment, mergingSegment } from "./guard-role-merging.js";
import { withoutDataHeredocs } from "./guard-role-heredoc.js";
import {
  isScriptWord,
  pathsIn,
  endsWithUrl,
  withoutAssignments,
  withoutSedScript,
} from "./guard-role-reach.js";
import { checkDeliveryBash } from "./guard-role-delivery.js";
import { block } from "./guard-verdict.js";

vi.mock("node:path");
vi.mock("./guard-role-merging.js");
vi.mock("./guard-role-allow.js");
vi.mock("./guard-role-reach.js");
vi.mock("./guard-role-heredoc.js");
vi.mock("./guard-role-writes.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-role-writes.js")>()),
  writes: vi.fn(),
}));
vi.mock("./guard-shell.js");
vi.mock("./guard-verdict.js");

const ROOT = "/repo";

const bash = (command: string) =>
  checkDeliveryBash("writer", false, command, ROOT);

beforeEach(() => {
  vi.mocked(splitSegments).mockImplementation((command) =>
    command.split(" && ").map((s) => s.split(" ")),
  );
  vi.mocked(commandOf).mockImplementation((tokens) => ({
    name: tokens[0] ?? "",
    args: tokens.slice(1),
  }));
  vi.mocked(resolve).mockImplementation((dir, path) =>
    path.startsWith("/") ? path : `${dir}/${path}`,
  );
  vi.mocked(isAbsolute).mockImplementation((path) => path.startsWith("/"));
  vi.mocked(relative).mockImplementation((from, to) =>
    to === from || to.startsWith(`${from}/`) ? "" : "../outside",
  );
  vi.mocked(mergingSegment).mockReturnValue(undefined);
  vi.mocked(judgingSegment).mockReturnValue(undefined);
  vi.mocked(writes).mockReturnValue(true);
  vi.mocked(withoutDataHeredocs).mockImplementation((command) => command);
  vi.mocked(withoutAssignments).mockImplementation((words) => [...words]);
  vi.mocked(withoutSedScript).mockImplementation((args) => [...args]);
  vi.mocked(isScriptWord).mockReturnValue(false);
  vi.mocked(endsWithUrl).mockReturnValue(false);
  vi.mocked(pathsIn).mockReturnValue([]);
  vi.mocked(block).mockImplementation((rule, message) => ({
    action: "block",
    rule,
    message,
  }));
});

describe("checkDeliveryBash: a path comes from the reach helpers", () => {
  it("allows a writing segment whose words name no path", () => {
    expect(bash("tee a")).toBeNull();
    expect(pathsIn).toHaveBeenCalledWith("a", ROOT, false);
  });

  it("blocks a writing segment when a word names a path outside the worktree", () => {
    vi.mocked(pathsIn).mockReturnValue(["/etc/hosts"]);

    expect(bash("tee a")).toMatchObject({ rule: "role-worktree" });
  });

  it("reads each word of an inline script as a script when the helper says so", () => {
    vi.mocked(isScriptWord).mockReturnValue(true);

    bash("node -e code");

    expect(pathsIn).toHaveBeenCalledWith("code", ROOT, true);
  });

  it("reads a word that is not a script word as plain text", () => {
    vi.mocked(isScriptWord).mockReturnValue(true);

    bash("tee a");

    expect(pathsIn).toHaveBeenCalledWith("a", ROOT, false);
  });

  it("scans the words without the leading assignments", () => {
    vi.mocked(withoutAssignments).mockReturnValue(["tee"]);

    bash("A=/etc/x tee b");

    expect(withoutAssignments).toHaveBeenCalledWith(["A=/etc/x"], ROOT);
    expect(pathsIn).toHaveBeenCalledWith("tee", ROOT, false);
    expect(pathsIn).toHaveBeenCalledWith("b", ROOT, false);
  });

  it("drops a sed script from the words it scans", () => {
    vi.mocked(withoutSedScript).mockReturnValue(["file"]);

    bash("sed -i script file");

    expect(withoutSedScript).toHaveBeenCalledWith(["-i", "script", "file"]);
    expect(pathsIn).toHaveBeenCalledWith("file", ROOT, false);
    expect(pathsIn).not.toHaveBeenCalledWith("script", ROOT, false);
  });

  it("keeps the arguments of a command that is not sed", () => {
    bash("tee -i script file");

    expect(withoutSedScript).not.toHaveBeenCalled();
    expect(pathsIn).toHaveBeenCalledWith("script", ROOT, false);
  });
});

describe("checkDeliveryBash: heredoc data is not scanned for a path", () => {
  it("splits the command without its data heredocs to find a path", () => {
    vi.mocked(withoutDataHeredocs).mockReturnValue("cd tools");

    expect(bash("cd /elsewhere && cat a")).toBeNull();
    expect(withoutDataHeredocs).toHaveBeenCalledWith("cd /elsewhere && cat a");
    expect(splitSegments).toHaveBeenCalledWith("cd tools");
  });

  it("still looks for a merge in the whole command", () => {
    vi.mocked(withoutDataHeredocs).mockReturnValue("cd tools");
    vi.mocked(mergingSegment).mockReturnValue(["gh", "pr", "merge"]);

    expect(bash("cd /elsewhere && cat a")).toMatchObject({
      rule: "role-no-merge",
    });
    expect(mergingSegment).toHaveBeenCalledWith("cd /elsewhere && cat a", ROOT);
  });
});

describe("checkDeliveryBash: a URL that ends a segment hides no command path in the next one", () => {
  beforeEach(() => {
    vi.mocked(endsWithUrl).mockImplementation((words) => words[0] === "fetch");
  });

  it("blocks a command path outside the worktree that follows a segment ending in a URL", () => {
    expect(bash("fetch u && /elsewhere/run")).toMatchObject({
      rule: "role-worktree",
    });
  });

  it("allows a command path inside the worktree after such a segment", () => {
    expect(bash("fetch u && /repo/bin/run")).toBeNull();
  });

  it("allows a command path outside the worktree after a segment that ends in no URL", () => {
    expect(bash("other u && /elsewhere/run")).toBeNull();
  });

  it("allows a command path outside the worktree after a segment that nothing scans", () => {
    vi.mocked(writes).mockReturnValue(false);

    expect(bash("fetch u && /elsewhere/run")).toBeNull();
  });
});
