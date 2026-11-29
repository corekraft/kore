import { beforeEach, describe, expect, it, vi } from "vitest";
import { bundleMainRoot } from "../runtime/index.js";
import { isInheritedFromCore } from "../terminal/index.js";
import { fakeDeps, type FakeDeps } from "./deps-support.js";
import { readRoleAgent } from "./exec-agent.js";
import { execCommand, launchClaude } from "./exec.js";
import {
  AGENT_JSON,
  ARGV,
  BUNDLE_URL,
  MAIN,
  MINTED,
  SCRUBBED,
  claudeRuns,
  from,
  answer,
} from "./exec-support.js";
import { hasIdentity, roleToken } from "./role-token.js";

vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
}));
vi.mock("../terminal/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../terminal/index.js")>()),
  isInheritedFromCore: vi.fn(),
}));
vi.mock("./exec-agent.js");
vi.mock("./role-token.js");

const HELD = {
  role: "writer",
  name: "fix-x",
  model: "claude-opus-5-5",
  effort: "high",
};
const HELD_ARGV = ARGV.slice(0, -1);

let deps: FakeDeps;

beforeEach(() => {
  vi.clearAllMocks();
  deps = fakeDeps();
  deps.env = { ...SCRUBBED };
  vi.mocked(bundleMainRoot).mockResolvedValue(MAIN);
  vi.mocked(isInheritedFromCore).mockReturnValue(false);
  vi.mocked(readRoleAgent).mockResolvedValue({
    ok: true,
    json: AGENT_JSON.writer ?? "",
  });
  vi.mocked(roleToken).mockResolvedValue({ token: MINTED });
  vi.mocked(hasIdentity).mockReturnValue(true);
  answer(deps);
});

describe("launchClaude with no brief starts claude with no positional prompt", () => {
  it("passes claude the fixed argv without the brief, so the pane idles until the spawn sends it", async () => {
    await launchClaude(from(deps, BUNDLE_URL), { ...HELD });

    expect(readRoleAgent).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      MAIN,
      "writer",
    );
    expect(roleToken).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      "writer",
    );
    expect(claudeRuns(deps)).toEqual([
      [
        "claude",
        HELD_ARGV,
        expect.objectContaining({
          inherit: true,
          env: expect.objectContaining({ GH_TOKEN: MINTED }),
        }),
      ],
    ]);
  });
});

describe("execCommand --hold starts claude with no first prompt", () => {
  it("runs claude held, with no brief operand, when --hold is given with no operand", async () => {
    const code = await execCommand.run({
      json: false,
      options: { ...HELD, hold: true },
      operand: undefined,
      deps: from(deps, BUNDLE_URL),
    });

    expect(code).toBe(0);
    expect(claudeRuns(deps)[0]?.[1]).toStrictEqual(HELD_ARGV);
  });

  it("refuses --hold with a brief operand, since the spawn sends the brief itself, and starts nothing", async () => {
    const code = await execCommand.run({
      json: false,
      options: { ...HELD, hold: true },
      operand: "Do it.",
      deps: from(deps, BUNDLE_URL),
    });

    expect(code).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      "session exec --hold takes no brief operand: the brief is sent to the pane once its model is verified. Rerun without the operand, or without --hold.\n",
    );
    expect(claudeRuns(deps)).toStrictEqual([]);
    expect(roleToken).not.toHaveBeenCalled();
  });

  it("still refuses a call without --hold and without a brief, so every other role keeps its brief", async () => {
    const code = await execCommand.run({
      json: false,
      options: {
        role: "writer",
        name: "fix-x",
        model: "claude-opus-5-5",
        effort: "high",
      },
      operand: undefined,
      deps: from(deps, BUNDLE_URL),
    });

    expect(code).toBe(1);
    expect(claudeRuns(deps)).toStrictEqual([]);
    expect(roleToken).not.toHaveBeenCalled();
  });
});
