import { beforeEach, describe, expect, it, vi } from "vitest";
import { isName } from "../ledger/index.js";
import { ghCallFields } from "./github-calls.js";
import { ghCallLabel } from "./github-call-label.js";
import { commandOf, shellText, splitSegments } from "./guard-shell.js";

vi.mock("../ledger/index.js", () => ({ isName: vi.fn() }));
vi.mock("./github-call-label.js", () => ({ ghCallLabel: vi.fn() }));
vi.mock("./guard-shell.js", () => ({
  splitSegments: vi.fn(),
  commandOf: vi.fn(),
  shellText: vi.fn(),
}));

const bash = (command: unknown) => ({
  tool_name: "Bash",
  tool_input: { command },
});

function segmentsOf(
  commands: Record<string, { name: string; args: string[] }>,
) {
  vi.mocked(splitSegments).mockImplementation((command) =>
    command.split(/ \| |\n/).map((text) => [text]),
  );
  vi.mocked(commandOf).mockImplementation(
    (segment) => commands[segment[0] ?? ""] ?? { name: "", args: [] },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(shellText).mockImplementation((command) => command);
  vi.mocked(isName).mockReturnValue(true);
  vi.mocked(ghCallLabel).mockImplementation((args) => args.join(" "));
});

describe("ghCallFields: one entry per gh invocation a Bash call runs", () => {
  it("gives each gh command of a compound command its own label, and skips the others", () => {
    segmentsOf({
      "gh pr checks 12": { name: "gh", args: ["pr", "checks", "12"] },
      "git status": { name: "git", args: ["status"] },
      "gh run list": { name: "gh", args: ["run", "list"] },
    });

    expect(
      ghCallFields(bash("gh pr checks 12 | git status | gh run list"), {}),
    ).toEqual([{ label: "pr checks 12" }, { label: "run list" }]);
  });

  it("gives nothing for a Bash call that runs no gh command", () => {
    segmentsOf({ "git status": { name: "git", args: ["status"] } });

    expect(ghCallFields(bash("git status"), {})).toEqual([]);
  });

  it("gives nothing for a tool other than Bash, even one that carries a command", () => {
    expect(
      ghCallFields(
        { tool_name: "Write", tool_input: { command: "gh pr list" } },
        {},
      ),
    ).toEqual([]);
    expect(vi.mocked(splitSegments)).not.toHaveBeenCalled();
  });

  it("gives nothing for a Bash call the guard blocked before it ran, so no gh request is counted", () => {
    segmentsOf({ "gh pr list": { name: "gh", args: ["pr", "list"] } });

    expect(
      ghCallFields(
        { ...bash("gh pr list"), hook_event_name: "PreToolUse" },
        {},
      ),
    ).toEqual([]);
  });

  it("gives the gh calls of a Bash call that ran, after its tool end", () => {
    segmentsOf({ "gh pr list": { name: "gh", args: ["pr", "list"] } });

    expect(
      ghCallFields(
        { ...bash("gh pr list"), hook_event_name: "PostToolUse" },
        {},
      ),
    ).toEqual([{ label: "pr list" }]);
  });

  it("gives nothing when the Bash call carries no command text", () => {
    expect(ghCallFields(bash(undefined), {})).toEqual([]);
  });

  it("carries the launch role from KORE_ROLE, so each call counts against the role that made it", () => {
    segmentsOf({ "gh pr list": { name: "gh", args: ["pr", "list"] } });

    expect(ghCallFields(bash("gh pr list"), { KORE_ROLE: "writer" })).toEqual([
      { label: "pr list", role: "writer" },
    ]);
  });

  it("leaves the role off when KORE_ROLE is not a name, rather than dropping the call", () => {
    segmentsOf({ "gh pr list": { name: "gh", args: ["pr", "list"] } });
    vi.mocked(isName).mockReturnValue(false);

    const [field] = ghCallFields(bash("gh pr list"), {
      KORE_ROLE: "bad role!",
    });

    expect(field).toEqual({ label: "pr list" });
    expect(field).not.toHaveProperty("role");
  });
});

describe("ghCallFields: text that is not a gh call", () => {
  it("gives nothing for a gh line inside a heredoc body, which is text and runs nothing", () => {
    vi.mocked(shellText).mockReturnValue("cat <<'EOF'");
    segmentsOf({
      "gh pr checks 1": { name: "gh", args: ["pr", "checks", "1"] },
    });

    expect(ghCallFields(bash("cat <<'EOF'\ngh pr checks 1\nEOF"), {})).toEqual(
      [],
    );
    expect(vi.mocked(shellText)).toHaveBeenCalledWith(
      "cat <<'EOF'\ngh pr checks 1\nEOF",
    );
  });
});
