import { beforeEach, describe, expect, it, vi } from "vitest";
import { bundleMainRoot } from "../runtime/index.js";
import { fakeDeps, type FakeDeps } from "./deps-support.js";
import { execCommand, launchClaude } from "./exec.js";
import {
  ARGV,
  BUNDLE_URL,
  MAIN,
  claudeRuns,
  defaults,
  flags,
  from,
  signer,
  answer,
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

const HELD = { role: "writer", model: "claude-opus-5-5", effort: "high" };
const HELD_ARGV = ARGV.slice(0, -1);

let deps: FakeDeps;

beforeEach(() => {
  vi.clearAllMocks();
  deps = fakeDeps();
  defaults(deps);
  vi.mocked(bundleMainRoot).mockResolvedValue(MAIN);
  crypto.createSign.mockReturnValue(signer());
  flags({ "role-tokens": true, "owner-writer": false });
  answer(deps);
});

describe("launchClaude with no brief starts claude with no positional prompt", () => {
  it("passes claude the fixed argv without the brief, so the pane idles until the spawn sends it", async () => {
    await launchClaude(from(deps, BUNDLE_URL), { ...HELD });

    expect(claudeRuns(deps)).toEqual([
      ["claude", expect.any(Array), expect.objectContaining({ inherit: true })],
    ]);
    expect(claudeRuns(deps)[0]?.[1]).toStrictEqual(HELD_ARGV);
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
  });

  it("still refuses a call without --hold and without a brief, so every other role keeps its brief", async () => {
    const code = await execCommand.run({
      json: false,
      options: { role: "writer", model: "claude-opus-5-5", effort: "high" },
      operand: undefined,
      deps: from(deps, BUNDLE_URL),
    });

    expect(code).toBe(1);
    expect(claudeRuns(deps)).toStrictEqual([]);
  });
});
