import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  flagRequires,
  parseManifest,
  readManifestText,
  readOverlay,
  type Overlay,
} from "../flag/index.js";
import { activate } from "./flag-activate-command.js";
import { mergeRunActivate } from "./flag-activate-merge-run.js";
import { fakeContext } from "./command-support.js";

vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("./flag-activate-merge-run.js", () => ({
  mergeRunActivate: vi.fn(),
}));
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  flagRequires: vi.fn(),
  parseManifest: vi.fn(),
  readManifestText: vi.fn(),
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
  vi.mocked(readManifestText).mockResolvedValue('{"flags":[]}');
  vi.mocked(parseManifest).mockReturnValue([]);
  vi.mocked(flagRequires).mockResolvedValue([]);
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

  it("keeps the plain path without --source, which refuses an undeclared flag before any merge-run", async () => {
    vi.mocked(readOverlay).mockResolvedValue({ ...vpsOverlay, features: {} });
    const { context, err } = fakeContext({
      options: { environment: "vps" },
      operand: FLAG,
    });
    expect(await activate.run(context)).toBe(1);
    expect(err()).toContain(`does not declare flag "${FLAG}"`);
    expect(mergeRunActivate).not.toHaveBeenCalled();
  });
});
