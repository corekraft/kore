import { beforeEach, describe, expect, it, vi } from "vitest";
import { readOverlay, type Overlay } from "../flag/index.js";
import { activate } from "./flag-activate-command.js";
import { mergeRunActivate } from "./flag-activate-merge-run.js";
import { fakeContext } from "./command-support.js";

vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("./flag-activate-merge-run.js", () => ({
  mergeRunActivate: vi.fn(),
}));
vi.mock("./flag-command-helpers.js", () => ({
  activationFor: vi.fn(),
  assertCanTurnOn: vi.fn(),
  guarded: vi.fn((_context: unknown, action: () => Promise<number>) =>
    action(),
  ),
  releaseLock: vi.fn(),
  root: vi.fn(() => Promise.resolve("/repo")),
  text: vi.fn((options: Record<string, unknown>, key: string) => {
    const value = options[key];
    return typeof value === "string" && value.trim() !== ""
      ? value.trim()
      : undefined;
  }),
}));
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  readOverlay: vi.fn(),
}));

const FLAG = "ingress-agentgateway";

const vpsOverlay: Overlay = {
  environment: "vps",
  path: "infra/environments/vps/environment.yaml",
  text: "",
  features: { [FLAG]: false },
  production: true,
};

beforeEach(() => {
  vi.mocked(readOverlay).mockResolvedValue(vpsOverlay);
  vi.mocked(mergeRunActivate).mockResolvedValue(0);
});

describe("flag activate hands --source to the merge-run path", () => {
  it("passes the flag, environment, overlay and source to mergeRunActivate and returns its exit code", async () => {
    const { context } = fakeContext({
      options: { environment: "vps", source: "merge-run" },
      operand: FLAG,
    });
    expect(await activate.run(context)).toBe(0);
    expect(mergeRunActivate).toHaveBeenCalledWith(context, "/repo", {
      flag: FLAG,
      environment: "vps",
      overlay: vpsOverlay,
      source: "merge-run",
    });
  });
});
