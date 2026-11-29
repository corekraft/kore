import { beforeEach, describe, expect, it, vi } from "vitest";
import { bundleMainRoot } from "../runtime/index.js";
import { contextOf, fakeDeps, type FakeDeps } from "./deps-support.js";
import { execCommand, launchClaude } from "./exec.js";
import {
  ARGV,
  BUNDLE_URL,
  INPUT,
  SCRUBBED,
  answer,
  claudeRuns,
  defaults,
  flags,
  from,
  signer,
  type Signer,
} from "./exec-support.js";

// The token path runs for real; only the JWT signing is stubbed.
const crypto = vi.hoisted(() => ({
  createSign: vi.fn<(algorithm: string) => Signer>(),
}));

vi.mock("node:crypto", () => crypto);
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
}));
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

let deps: FakeDeps;

beforeEach(() => {
  vi.clearAllMocks();
  deps = fakeDeps();
  defaults(deps);
  vi.mocked(bundleMainRoot).mockResolvedValue("/repo");
  crypto.createSign.mockReturnValue(signer());
  flags({ "role-tokens": true, "owner-writer": false });
  answer(deps);
});

describe("launchClaude: the pane's identity is stamped into claude's environment", () => {
  it("stamps KORE_ROLE, KORE_AGENT and KORE_MODEL with the role, the session name and the model it was given", async () => {
    await launchClaude(from(deps, BUNDLE_URL), INPUT);

    expect(claudeRuns(deps)).toEqual([
      [
        "claude",
        ARGV,
        expect.objectContaining({
          env: expect.objectContaining({
            KORE_ROLE: "writer",
            KORE_AGENT: "fix-x",
            KORE_MODEL: "claude-opus-5-5",
          }),
        }),
      ],
    ]);
  });

  it("never lets an inherited KORE_ROLE, KORE_AGENT or KORE_MODEL reach claude; only the stamped values do", async () => {
    deps.env = {
      ...SCRUBBED,
      KORE_ROLE: "judge",
      KORE_AGENT: "judge-one",
      KORE_MODEL: "claude-fake-model",
    };

    await launchClaude(from(deps, BUNDLE_URL), INPUT);

    expect(claudeRuns(deps)).toEqual([
      [
        "claude",
        ARGV,
        expect.objectContaining({
          env: expect.objectContaining({
            KORE_ROLE: "writer",
            KORE_AGENT: "fix-x",
            KORE_MODEL: "claude-opus-5-5",
          }),
        }),
      ],
    ]);
  });
});

describe("execCommand: the session name flag", () => {
  it("refuses a call with no --name, naming the flag, and starts nothing", async () => {
    const code = await execCommand.run(
      contextOf(deps, {
        operand: "Do it.",
        options: { role: "writer", model: "claude-opus-5-5", effort: "high" },
      }),
    );

    expect(code).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      "session exec needs --role, --model, --effort and --name, and one brief operand. Rerun with all of them.\n",
    );
    expect(deps.runner.run).not.toHaveBeenCalled();
  });

  it("refuses an empty --name the same way, and starts nothing", async () => {
    const code = await execCommand.run(
      contextOf(deps, {
        operand: "Do it.",
        options: {
          role: "writer",
          name: "",
          model: "claude-opus-5-5",
          effort: "high",
        },
      }),
    );

    expect(code).toBe(1);
    expect(deps.runner.run).not.toHaveBeenCalled();
  });
});
