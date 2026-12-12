import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  FlagError,
  clearanceAccepted,
  flagRequires,
  isWaiverRefusal,
  proofAudit,
  readOverlay,
  unprovenLine,
  waivedLine,
  withFlagOn,
} from "../flag/index.js";
import type { Command, CommandContext, FileSystem } from "../runtime/index.js";
import {
  activationFor,
  assertCanTurnOn,
  guarded,
  releaseLock,
  root,
  text,
} from "./flag-command-helpers.js";
import { openLedger } from "./ledger-commands.js";
import { flagCommands } from "./flag-commands.js";
import { provenanceOn } from "./outcome-provenance.js";
import { fakeContext, fakeLedger } from "./command-support.js";

vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("../judge/index.js");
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
vi.mock("./ledger-commands.js");
vi.mock("./flag-activate-owner-stop.js", () => ({
  underOwnerStop: <T>(wrapped: T): T => wrapped,
}));
vi.mock("./outcome-provenance.js");
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  readManifestText: vi.fn(() => Promise.resolve('{"flags":[]}')),
  parseManifest: vi.fn(() => []),
  clearanceAccepted: vi.fn(),
  exitAfterCleanupTicket: vi.fn(() => Promise.resolve(0)),
  flagRequires: vi.fn(),
  isWaiverRefusal: vi.fn(),
  readOverlay: vi.fn(),
  proofAudit: vi.fn(),
  unprovenLine: vi.fn(),
  waivedLine: vi.fn(),
  withFlagOn: vi.fn(),
}));

const FLAG = "ingress-agentgateway";
const PROOF = {
  idea: "0001",
  path: "docs/ideas/0001-proof.md",
  source: "live-run" as const,
};
const FAILED = 1;
const OVERLAY = "infra/environments/local/environment.yaml";

const flagContext = (overrides: Partial<CommandContext> = {}) => {
  const fake = fakeContext({
    options: { environment: "local" },
    operand: FLAG,
    ...overrides,
  });
  fake.deps.fs.readdir = vi.fn<FileSystem["readdir"]>(() =>
    Promise.resolve([]),
  );
  return fake;
};

function command(name: "activate" | "audit"): Command {
  const found = flagCommands[name];
  if (found === undefined) {
    throw new Error(`flag commands have no ${name} command`);
  }
  return found;
}

function overlay(on: boolean) {
  return {
    environment: "local",
    path: OVERLAY,
    text: "",
    features: { [FLAG]: on },
    production: false,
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
  vi.mocked(clearanceAccepted).mockResolvedValue(false);
  vi.mocked(flagRequires).mockResolvedValue([]);
  vi.mocked(readOverlay).mockResolvedValue(overlay(false));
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
  vi.mocked(provenanceOn).mockResolvedValue(false);
});

describe("flag activate compares a main-lock proof with the release chart lock", () => {
  const RELEASE = { cilium: { version: "1.0.0", digest: "sha256:a" } };
  const LOCK_OPTIONS = {
    environment: "local",
    "chart-lock": "release.lock.json",
  };

  it("hands the proof the release lock that the helper reads for --chart-lock", async () => {
    vi.mocked(releaseLock).mockResolvedValue(RELEASE);
    const { context } = flagContext({ options: LOCK_OPTIONS });
    expect(await command("activate").run(context)).toBe(0);
    expect(releaseLock).toHaveBeenCalledWith(context, "/repo");
    expect(activationFor).toHaveBeenCalledWith(
      context,
      "/repo",
      expect.objectContaining({
        flag: FLAG,
        environment: "local",
        release: RELEASE,
      }),
    );
  });

  it("hands the proof no release lock when the helper finds none to read", async () => {
    const { context } = flagContext();
    expect(await command("activate").run(context)).toBe(0);
    expect(activationFor).toHaveBeenCalledWith(
      context,
      "/repo",
      expect.objectContaining({
        flag: FLAG,
        environment: "local",
        release: undefined,
      }),
    );
  });

  it("refuses when every matching live run was refused, naming each reason, leaving the overlay unchanged and saying to re-prove", async () => {
    vi.mocked(releaseLock).mockResolvedValue(RELEASE);
    vi.mocked(activationFor).mockResolvedValue({
      proof: undefined,
      refused: [
        "docs/ideas/0001-proof.md: its main-lock charts differ from the release lock: cilium (version 9.9.9, release lock 1.0.0)",
      ],
    });
    const { context, err, writeFile } = flagContext({
      options: LOCK_OPTIONS,
    });
    expect(await command("activate").run(context)).toBe(FAILED);
    expect(err()).toBe(
      `No live run of ${FLAG} in local counts, so ${OVERLAY} is unchanged: docs/ideas/0001-proof.md: its main-lock charts differ from the release lock: cilium (version 9.9.9, release lock 1.0.0). Re-prove it live on charts equal to the release chart lock, then record a new verification outcome with --lock and --charts.\n`,
    );
    expect(writeFile).not.toHaveBeenCalled();
    expect(openLedger).not.toHaveBeenCalled();
  });
});

describe("flag activate's lock refusal names --path while proof-provenance is on", () => {
  const REFUSAL = {
    proof: undefined,
    refused: [
      "docs/ideas/0001-proof.md: its main-lock charts differ from the release lock: cilium (version 9.9.9, release lock 1.0.0)",
    ],
  };
  const RELEASE = { cilium: { version: "1.0.0", digest: "sha256:a" } };

  it("says the new verification outcome needs --path <flagged path> too, reading proof-provenance from the local overlay in the root", async () => {
    vi.mocked(releaseLock).mockResolvedValue(RELEASE);
    vi.mocked(activationFor).mockResolvedValue(REFUSAL);
    vi.mocked(provenanceOn).mockResolvedValue(true);
    const { context, err } = flagContext({
      options: {
        environment: "local",
        "chart-lock": "release.lock.json",
      },
    });
    expect(await command("activate").run(context)).toBe(FAILED);
    expect(provenanceOn).toHaveBeenCalledWith(expect.anything(), "/repo");
    expect(err()).toBe(
      `No live run of ${FLAG} in local counts, so ${OVERLAY} is unchanged: docs/ideas/0001-proof.md: its main-lock charts differ from the release lock: cilium (version 9.9.9, release lock 1.0.0). Re-prove it live on charts equal to the release chart lock, then record a new verification outcome with --lock and --charts and --path <flagged path>.\n`,
    );
  });
});

describe("flag activate under a waiver that stands in for a refused live run", () => {
  const REASON =
    "docs/ideas/0001-proof.md: its main-lock charts differ from the release lock: cilium (version 9.9.9, release lock 1.0.0)";

  beforeEach(() => {
    vi.mocked(activationFor).mockResolvedValue({
      proof: { ...PROOF, idea: "0002", source: "owner-waiver" },
      refused: [REASON],
    });
    vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
  });

  it("warns with the refused live run's reasons, naming the charts, before saying the waiver is used", async () => {
    const { context, out } = flagContext();
    expect(await command("activate").run(context)).toBe(0);
    expect(out()).toBe(
      `warning: a live run of ${FLAG} in local was refused, ${REASON}\nFlag ${FLAG} is on in local under an owner waiver, not a live run; proof: ${PROOF.path}\n`,
    );
  });

  it("carries the refused reasons in the JSON output", async () => {
    const { context, out } = flagContext({ json: true });
    expect(await command("activate").run(context)).toBe(0);
    expect(JSON.parse(out())).toMatchObject({
      source: "owner-waiver",
      refused: [REASON],
    });
  });

  it("prints no warning and no refused field when a proof counts with nothing refused", async () => {
    vi.mocked(activationFor).mockResolvedValue({ proof: PROOF, refused: [] });
    const { context, out } = flagContext({ json: true });
    expect(await command("activate").run(context)).toBe(0);
    expect(JSON.parse(out())).not.toHaveProperty("refused");
  });
});
