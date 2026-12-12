import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  FlagError,
  flagRequires,
  isWaiverRefusal,
  readOverlay,
  proofAudit,
  unprovenLine,
  waivedLine,
  withFlagOn,
} from "../flag/index.js";
import type { Command } from "../runtime/index.js";
import {
  activationFor,
  assertCanTurnOn,
  guarded,
  releaseLock,
  root,
  text,
} from "./flag-command-helpers.js";
import { openLedger } from "./ledger-commands.js";
import { noOutcomeMessage } from "./flag-activate-messages.js";
import { provenanceOn } from "./outcome-provenance.js";
import { flagCommands } from "./flag-commands.js";
import type { CommandContext, FileSystem } from "../runtime/index.js";
import { fakeContext, fakeLedger } from "./command-support.js";

vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("../judge/index.js");
vi.mock("./ledger-commands.js");
vi.mock("./flag-activate-owner-stop.js", () => ({
  underOwnerStop: <T>(wrapped: T): T => wrapped,
}));
vi.mock("./flag-activate-messages.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./flag-activate-messages.js")>()),
  noOutcomeMessage: vi.fn(),
}));
vi.mock("./flag-command-helpers.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./flag-command-helpers.js")>()),
  activationFor: vi.fn(),
  assertCanTurnOn: vi.fn(),
  guarded: vi.fn(),
  releaseLock: vi.fn(),
  root: vi.fn(),
  text: vi.fn(),
}));
vi.mock("./outcome-provenance.js");
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  readManifestText: vi.fn(() => Promise.resolve('{"flags":[]}')),
  parseManifest: vi.fn(() => []),
  clearanceAccepted: vi.fn(() => Promise.resolve(false)),
  flagRequires: vi.fn(),
  isWaiverRefusal: vi.fn(),
  readOverlay: vi.fn(),
  proofAudit: vi.fn(),
  unprovenLine: vi.fn(),
  waivedLine: vi.fn(),
  withFlagOn: vi.fn(),
}));

const FLAG = "ingress-agentgateway";
const WAIVER_REFUSAL =
  "docs/ideas/0001-proof.md: an owner waiver is not accepted in production environment vps (ADR 0147), so a live run is required";
const CHART_REFUSAL =
  "docs/ideas/0002-proof.md: its main-lock charts differ from the release lock: cilium (version 9.9.9, release lock 1.0.0)";
const CHART_ADVICE = "--lock and --charts";
const PROOF = {
  idea: "0001",
  path: "docs/ideas/0001-proof.md",
  source: "live-run" as const,
};
const FAILED = 1;
const VPS_OVERLAY = "infra/environments/vps/environment.yaml";

const vpsContext = (overrides: Partial<CommandContext> = {}) => {
  const fake = fakeContext({
    options: { environment: "vps" },
    operand: FLAG,
    ...overrides,
  });
  fake.deps.fs.readdir = vi.fn<FileSystem["readdir"]>(() =>
    Promise.resolve([]),
  );
  return fake;
};

function command(name: "activate"): Command {
  const found = flagCommands[name];
  if (found === undefined) {
    throw new Error(`flag commands have no ${name} command`);
  }
  return found;
}

function vpsOverlay() {
  return {
    environment: "vps",
    path: VPS_OVERLAY,
    text: "",
    features: { [FLAG]: false },
    production: true,
  };
}

function stringOption(options: CommandContext["options"], key: string) {
  const value = options[key];
  return typeof value === "string" ? value : undefined;
}

async function refusalAsExit(
  context: CommandContext,
  action: () => Promise<number>,
): Promise<number> {
  try {
    return await action();
  } catch (error) {
    if (!(error instanceof FlagError)) {
      throw error;
    }
    context.deps.stderr(`${error.message}\n`);
    return FAILED;
  }
}

beforeEach(() => {
  vi.mocked(guarded).mockImplementation(refusalAsExit);
  vi.mocked(root).mockResolvedValue("/repo");
  vi.mocked(text).mockImplementation(stringOption);
  vi.mocked(releaseLock).mockResolvedValue(undefined);
  vi.mocked(assertCanTurnOn).mockResolvedValue(undefined);
  vi.mocked(flagRequires).mockResolvedValue([]);
  vi.mocked(provenanceOn).mockResolvedValue(false);
  vi.mocked(readOverlay).mockResolvedValue(vpsOverlay());
  vi.mocked(activationFor).mockResolvedValue({ proof: PROOF, refused: [] });
  vi.mocked(withFlagOn).mockReturnValue("TURNED ON");
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
  vi.mocked(proofAudit).mockResolvedValue({
    unproven: [],
    waived: [],
    measuring: [],
  });
  vi.mocked(unprovenLine).mockImplementation((u) => `line ${u.flag}`);
  vi.mocked(waivedLine).mockImplementation((w) => `waived ${w.flag}`);
  vi.mocked(isWaiverRefusal).mockReturnValue(false);
});

describe("flag activate in a production environment (ADR 0147)", () => {
  it("refuses an owner waiver, names it, ends with the live-run guidance, and leaves the overlay unchanged", async () => {
    vi.mocked(activationFor).mockResolvedValue({
      proof: undefined,
      refused: [WAIVER_REFUSAL],
    });
    vi.mocked(isWaiverRefusal).mockReturnValue(true);
    vi.mocked(noOutcomeMessage).mockReturnValue("NO LIVE RUN MESSAGE");
    const { context, err, writeFile } = vpsContext();
    expect(await command("activate").run(context)).toBe(FAILED);
    expect(err()).toBe(`${WAIVER_REFUSAL}. NO LIVE RUN MESSAGE\n`);
    expect(err()).not.toContain(CHART_ADVICE);
    expect(noOutcomeMessage).toHaveBeenCalledWith(
      FLAG,
      "vps",
      vpsOverlay(),
      false,
      false,
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("keeps the chart-lock advice when a live run was refused for its charts, with or without a waiver beside it", async () => {
    vi.mocked(activationFor).mockResolvedValue({
      proof: undefined,
      refused: [CHART_REFUSAL, WAIVER_REFUSAL],
    });
    vi.mocked(isWaiverRefusal).mockImplementation(
      (reason) => reason === WAIVER_REFUSAL,
    );
    const { context, err, writeFile } = vpsContext();
    expect(await command("activate").run(context)).toBe(FAILED);
    expect(err()).toContain(CHART_ADVICE);
    expect(noOutcomeMessage).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("passes the production overlay to the wording module and throws what it returns when no live run is recorded", async () => {
    vi.mocked(activationFor).mockResolvedValue({
      proof: undefined,
      refused: [],
    });
    vi.mocked(noOutcomeMessage).mockReturnValue("NO LIVE RUN MESSAGE");
    const { context, err, writeFile } = vpsContext();
    expect(await command("activate").run(context)).toBe(FAILED);
    expect(noOutcomeMessage).toHaveBeenCalledWith(
      FLAG,
      "vps",
      vpsOverlay(),
      false,
      false,
    );
    expect(err()).toBe("NO LIVE RUN MESSAGE\n");
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("hands the proof the production overlay, so the proof is asked to refuse waivers", async () => {
    await command("activate").run(vpsContext().context);
    expect(activationFor).toHaveBeenCalledWith(
      expect.anything(),
      "/repo",
      expect.objectContaining({ overlay: vpsOverlay() }),
    );
  });

  it("still turns the flag on in vps from a live run", async () => {
    const { context, out } = vpsContext();
    expect(await command("activate").run(context)).toBe(0);
    expect(out()).toBe(`Flag ${FLAG} is on in vps; proof: ${PROOF.path}\n`);
  });
});

describe("flag activate reads a kore-vps live run for the vps overlay", () => {
  it("hands the proof the kubeContext overlay, and turns the flag on when a run counts", async () => {
    const kubeOverlay = { ...vpsOverlay(), kubeContext: "kore-vps" };
    vi.mocked(readOverlay).mockResolvedValue(kubeOverlay);
    const { context, writeFile } = vpsContext();
    expect(await command("activate").run(context)).toBe(0);
    expect(activationFor).toHaveBeenCalledWith(
      context,
      "/repo",
      expect.objectContaining({ environment: "vps", overlay: kubeOverlay }),
    );
    expect(writeFile).toHaveBeenCalledWith(`/repo/${VPS_OVERLAY}`, "TURNED ON");
  });

  it("hands the proof the vps overlay under its own name while the switch is off", async () => {
    await command("activate").run(vpsContext().context);
    expect(activationFor).toHaveBeenCalledWith(
      expect.anything(),
      "/repo",
      expect.objectContaining({ environment: "vps", overlay: vpsOverlay() }),
    );
  });

  it("refuses and leaves the overlay unchanged when the kubeContext run does not count", async () => {
    vi.mocked(readOverlay).mockResolvedValue({
      ...vpsOverlay(),
      kubeContext: "kore-vps",
    });
    vi.mocked(activationFor).mockResolvedValue({
      proof: undefined,
      refused: [],
    });
    vi.mocked(noOutcomeMessage).mockReturnValue("NO LIVE RUN MESSAGE");
    const { context, err, writeFile } = vpsContext();
    expect(await command("activate").run(context)).toBe(FAILED);
    expect(err()).toBe("NO LIVE RUN MESSAGE\n");
    expect(writeFile).not.toHaveBeenCalled();
  });
});
