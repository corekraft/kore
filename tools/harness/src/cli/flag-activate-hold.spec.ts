import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activationProof,
  flagRequires,
  readOverlay,
  withFlagOn,
} from "../flag/index.js";
import { openLedger } from "./ledger-commands.js";
import { activate } from "./flag-activate-command.js";
import { underOwnerStop } from "./flag-activate-owner-stop.js";
import { ownerStopOf } from "./owner-stop-gate.js";
import { ownerLogin } from "./poll-helpers.js";
import { fakeContext, fakeLedger } from "./command-support.js";

vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("./ledger-commands.js");
vi.mock("./owner-stop-gate.js", () => ({ ownerStopOf: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({
  DEFAULT_REPO: "corekraft/kore",
  ownerLogin: vi.fn(),
}));
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  activationProof: vi.fn(),
  flagRequires: vi.fn(),
  readOverlay: vi.fn(),
  withFlagOn: vi.fn(),
}));

const FLAG = "ingress-agentgateway";
const REASON = "The owner's hold all on #1923 stands.";

function run(env: Record<string, string>) {
  const fake = fakeContext({
    options: { environment: "local" },
    operand: FLAG,
  });
  const context = { ...fake.context, deps: { ...fake.deps, env } };
  return {
    ...fake,
    context,
    done: () => underOwnerStop(activate).run(context),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(flagRequires).mockResolvedValue([]);
  vi.mocked(readOverlay).mockResolvedValue({
    environment: "local",
    path: "infra/environments/local/environment.yaml",
    text: "",
    features: { [FLAG]: false },
    production: false,
  });
  vi.mocked(activationProof).mockResolvedValue({
    proof: { idea: "0001", path: "docs/ideas/0001.md", source: "live-run" },
    refused: [],
  });
  vi.mocked(withFlagOn).mockReturnValue("TURNED ON");
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
  vi.mocked(ownerLogin).mockResolvedValue("owner-login");
  vi.mocked(ownerStopOf).mockResolvedValue({ stopped: true, reason: REASON });
});

describe("flag activate under the owner's stop", () => {
  it("refuses a loop session, naming the hold, and leaves the overlay unchanged", async () => {
    const { done, err, writeFile, context } = run({ KORE_ROLE: "lead" });

    expect(await done()).toBe(1);

    expect(ownerStopOf).toHaveBeenCalledWith(
      context,
      "/repo",
      "corekraft/kore",
      "owner-login",
    );
    expect(err()).toBe(
      `Not turning ${FLAG} on, since a loop session may not activate a flag during the owner's stop. ${REASON}\n`,
    );
    expect(writeFile).not.toHaveBeenCalled();
    expect(openLedger).not.toHaveBeenCalled();
  });

  it("activates for a loop session once no hold stands", async () => {
    vi.mocked(ownerStopOf).mockResolvedValue({ stopped: false });
    const { done, writeFile } = run({ KORE_ROLE: "lead" });

    expect(await done()).toBe(0);

    expect(writeFile).toHaveBeenCalled();
  });

  it("does not read the hold for a run that is no loop session", async () => {
    const { done, writeFile } = run({});

    expect(await done()).toBe(0);

    expect(ownerStopOf).not.toHaveBeenCalled();
    expect(writeFile).toHaveBeenCalled();
  });

  it.each([
    [
      "the hold cannot be read",
      () => vi.mocked(ownerStopOf).mockResolvedValue({ error: "unreadable" }),
    ],
    [
      "the owner's login cannot be read",
      () => vi.mocked(ownerLogin).mockResolvedValue({ error: "unreadable" }),
    ],
  ])("refuses a loop session when %s", async (_name, arrange) => {
    arrange();
    const { done, err, writeFile } = run({ KORE_ROLE: "lead" });

    expect(await done()).toBe(1);

    expect(err()).toBe("unreadable\n");
    expect(writeFile).not.toHaveBeenCalled();
  });
});
