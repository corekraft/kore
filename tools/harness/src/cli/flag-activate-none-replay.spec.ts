import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activationProofWithRunGate,
  flagRequires,
  readOverlay,
  withFlagOn,
} from "../flag/index.js";
import type { Command } from "../runtime/index.js";
import { noneReplayGate } from "../judge/index.js";
import { openLedger } from "./ledger-commands.js";
import { flagCommands } from "./flag-commands.js";
import { fakeContext, fakeLedger } from "./command-support.js";

vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("./ledger-commands.js");
vi.mock("./flag-activate-owner-stop.js", () => ({
  underOwnerStop: <T>(wrapped: T): T => wrapped,
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  noneReplayGate: vi.fn(),
}));
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  readManifestText: vi.fn(() => Promise.resolve('{"flags":[]}')),
  parseManifest: vi.fn(() => []),
  activationProofWithRunGate: vi.fn(),
  assertMayTurnOn: vi.fn(),
  flagRequires: vi.fn().mockResolvedValue([]),
  proofEnvironments: vi.fn(
    (_fs: unknown, _root: string, target: { environment: string }) =>
      Promise.resolve(target.environment),
  ),
  readOverlay: vi.fn(),
  withFlagOn: vi.fn(),
}));

const FLAG = "judge-pattern-none";
const OVERLAY = "infra/environments/local/environment.yaml";
const PROOF = {
  idea: "0224",
  path: "docs/ideas/0131-proof.md",
  source: "live-run" as const,
};
const FAILED = 1;

function command(): Command {
  const found = flagCommands["activate"];
  if (found === undefined) {
    throw new Error("flag commands have no activate command");
  }
  return found;
}

const contextFor = (flag: string) =>
  fakeContext({ options: { environment: "local" }, operand: flag });

const overlayWith = (features: Record<string, boolean>) => ({
  environment: "local",
  path: OVERLAY,
  text: "",
  features,
});

beforeEach(() => {
  vi.mocked(flagRequires).mockResolvedValue([]);
  vi.mocked(activationProofWithRunGate).mockResolvedValue({
    proof: PROOF,
    refused: [],
  });
  vi.mocked(withFlagOn).mockReturnValue("TURNED ON");
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
  vi.mocked(readOverlay).mockResolvedValue(overlayWith({ [FLAG]: false }));
  vi.mocked(noneReplayGate).mockResolvedValue(undefined);
});

describe("flag activate refuses judge-pattern-none until a replay passes", () => {
  it("refuses, with the replay's reason, and leaves the overlay unchanged", async () => {
    vi.mocked(noneReplayGate).mockResolvedValue(
      "The replay of judge-pattern-none recorded fail: pull request 2 adds new behaviour.",
    );
    const { context, err, writeFile } = contextFor(FLAG);
    expect(await command().run(context)).toBe(FAILED);
    expect(err()).toContain("pull request 2 adds new behaviour");
    expect(writeFile).not.toHaveBeenCalled();
    expect(activationProofWithRunGate).not.toHaveBeenCalled();
  });

  it("turns the flag on once the replay has passed and the proof stands", async () => {
    const { context, writeFile } = contextFor(FLAG);
    expect(await command().run(context)).toBe(0);
    expect(
      writeFile.mock.calls.filter(([path]) => path === "/repo/" + OVERLAY),
    ).toEqual([["/repo/" + OVERLAY, "TURNED ON"]]);
  });
});

describe("flag activate asks the replay gate only about judge-pattern-none", () => {
  it("does not read a replay for any other flag", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ "external-gateway-limits": false }),
    );
    const { context } = contextFor("external-gateway-limits");
    await command().run(context);
    expect(noneReplayGate).not.toHaveBeenCalled();
  });
});
