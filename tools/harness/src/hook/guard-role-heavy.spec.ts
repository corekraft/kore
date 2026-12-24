import { beforeEach, describe, expect, it, vi } from "vitest";
import { heavyRunTail, joinWords } from "../heavy/index.js";
import { heavyScanSegments } from "./guard-heavy-form.js";
import { checkDelivery } from "./guard-role-delivery.js";
import { checkProtected } from "./guard-role-protected.js";
import { checkRole } from "./guard-role.js";
import { weigh } from "./guard-verdict.js";

vi.mock("./guard-role-delivery.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-role-delivery.js")>()),
  checkDelivery: vi.fn(),
}));
vi.mock("./guard-heavy-form.js", () => ({
  heavyScanSegments: vi.fn(),
}));
vi.mock("../heavy/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../heavy/index.js")>()),
  heavyRunTail: vi.fn(),
  joinWords: vi.fn(),
}));
vi.mock("./guard-role-protected.js");
vi.mock("./guard-verdict.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./guard-verdict.js")>();
  return {
    ...actual,
    weigh: vi.fn(actual.weigh),
  };
});

const ROOT = "/repo";

const hit = (rule: string, message: string) => ({
  action: "block" as const,
  rule,
  message,
});

const call = (
  role: unknown,
  tool: string,
  input: Record<string, unknown>,
  cwd?: string,
) => checkRole(role, tool, input, ROOT, { cwd: cwd ?? ROOT });

function segmentsOf(command: string) {
  const parts = command.split(/\s*(&&|;)\s*/);
  const segments = [];
  for (let at = 0; at < parts.length; at += 2) {
    const words = (parts[at] as string).split(" ");
    segments.push({
      words,
      open: words.map(() => false),
      andFollows: parts[at + 1] === "&&",
    });
  }
  return segments;
}

const lastWeighed = () => vi.mocked(weigh).mock.calls.at(-1)?.[0];

function refusingIn(folder: string) {
  return (
    _role: unknown,
    _reporting: unknown,
    _tool: unknown,
    input: Record<string, unknown>,
    place: { cwd: string },
  ) =>
    place.cwd === folder && String(input["command"]).startsWith("rm ")
      ? hit("role-worktree", "outside")
      : null;
}

beforeEach(() => {
  vi.mocked(checkProtected).mockReturnValue(null);
  vi.mocked(checkDelivery).mockReturnValue(null);
  vi.mocked(heavyScanSegments).mockImplementation(segmentsOf);
  vi.mocked(heavyRunTail).mockImplementation((segment) => {
    const at = segment.indexOf("heavy-run");
    return at < 0 ? undefined : segment.slice(segment.indexOf("--") + 1);
  });
  vi.mocked(joinWords).mockImplementation((words) => words.join(" "));
  vi.mocked(weigh).mockClear();
});

describe("checkRole: a heavy run's command is judged in the folder its cd leaves", () => {
  it("judges the command after the separator in the folder that an earlier cd leaves", () => {
    call("writer", "Bash", {
      command: "cd tools/harness && harness harness heavy-run -- cp ../x y",
    });

    expect(checkDelivery).toHaveBeenCalledWith(
      "writer",
      false,
      "Bash",
      { command: "cp ../x y" },
      { root: ROOT, cwd: `${ROOT}/tools/harness` },
    );
  });

  it("judges a heavy run after a && cd only in the folder that cd leaves", () => {
    call("writer", "Bash", {
      command: "cd tools/harness && harness harness heavy-run -- cp ../x y",
    });

    expect(checkDelivery).not.toHaveBeenCalledWith(
      "writer",
      false,
      "Bash",
      { command: "cp ../x y" },
      { root: ROOT, cwd: ROOT },
    );
  });
});

describe("checkRole: a heavy run's refusals, from each folder it can reach", () => {
  it("weighs the finding of each heavy run in one command, not only the first", () => {
    vi.mocked(checkDelivery).mockImplementation(
      (_role, _reporting, _tool, input) => {
        if (input["command"] === "rm x") {
          return hit("role-worktree", "outside");
        }
        if (input["command"] === "git push origin main") {
          return hit("role-no-merge", "a merge");
        }
        return null;
      },
    );

    call("writer", "Bash", {
      command:
        "harness harness heavy-run -- rm x && harness harness heavy-run -- git push origin main",
    });

    expect(weigh).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ rule: "role-worktree" }),
        expect.objectContaining({ rule: "role-no-merge" }),
      ]),
    );
  });

  it("warns under the audit rule heavy-run when only a folder that a ; cd reaches refuses", () => {
    vi.mocked(checkDelivery).mockImplementation(refusingIn(ROOT));

    call("writer", "Bash", {
      command: "cd tools/harness; harness harness heavy-run -- rm -f ../x",
    });

    expect(lastWeighed()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: "warn", rule: "heavy-run" }),
      ]),
    );
  });

  it("keeps enforced a refusal that the folder a direct call judges gives", () => {
    vi.mocked(checkDelivery).mockImplementation(refusingIn("/"));

    call("writer", "Bash", {
      command: "cd ..; harness harness heavy-run -- rm -f x",
    });

    expect(lastWeighed()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: "block", rule: "role-worktree" }),
      ]),
    );
  });
});
