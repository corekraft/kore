import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps, CommandContext } from "../runtime/index.js";
import { sweepCleanupTickets } from "./cleanup-sweep.js";
import { planCleanupSweep } from "./cleanup-sweep-plan.js";
import {
  createTicket,
  findPredecessor,
  findTicket,
} from "./cleanup-ticket-issue.js";
import { parseManifest, readManifestText } from "./manifest.js";
import { FlagError } from "./overlay.js";
import type { Overlay } from "./overlay.js";
import type { Proof } from "./proof.js";

vi.mock("./cleanup-ticket-issue.js", () => ({
  createTicket: vi.fn(),
  findPredecessor: vi.fn(),
  findTicket: vi.fn(),
}));

vi.mock("./manifest.js", () => ({
  parseManifest: vi.fn(),
  readManifestText: vi.fn(),
}));

vi.mock("./cleanup-sweep-plan.js", () => ({
  planCleanupSweep: vi.fn(),
}));

const BASE = "/repo";
const RERUN = "ingress-agentgateway";
const TICKETS_FLAG = "flag-cleanup-tickets";
const PREDECESSOR = {
  number: 9000,
  url: "https://github.com/corekraft/kore/issues/9000",
  title: "Retire flag ingress-old: delete its off path",
};
const EXISTING_URL = "https://github.com/corekraft/kore/issues/8000";
const PROOFS = new Map<string, Proof>();

function overlayWith(
  features: Record<string, boolean>,
  environment = "local",
): Overlay {
  return {
    environment,
    path: `infra/environments/${environment}/environment.yaml`,
    text: "",
    features,
  };
}

const SWEEP_ON = () => overlayWith({ [TICKETS_FLAG]: true });

function fakeContext() {
  const stderr = vi.fn();
  const deps = { fs: {}, stderr } as unknown as CliDeps;
  const context = { json: false, options: {}, deps } satisfies CommandContext;
  return { context, stderr };
}

function plannedFlags(...flags: string[]) {
  vi.mocked(planCleanupSweep).mockReturnValue({
    candidates: flags,
    skipped: [],
  });
}

function ticketFor(flag: string) {
  return {
    number: 9100,
    url: `https://github.com/corekraft/kore/issues/${flag.length}`,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readManifestText).mockResolvedValue("");
  vi.mocked(parseManifest).mockReturnValue([]);
  vi.mocked(findTicket).mockResolvedValue(undefined);
  vi.mocked(findPredecessor).mockResolvedValue(undefined);
  vi.mocked(createTicket).mockImplementation(async (_c, _b, flag) =>
    ticketFor(flag),
  );
  plannedFlags();
});

describe("cleanup sweep does nothing while it is off", () => {
  it("reads no file and opens no ticket while flag-cleanup-tickets is off in local", async () => {
    const { context } = fakeContext();
    const loadProofs = vi.fn(() => Promise.resolve(PROOFS));
    await sweepCleanupTickets(
      context,
      BASE,
      overlayWith({ [TICKETS_FLAG]: false }),
      RERUN,
      loadProofs,
    );
    expect(readManifestText).not.toHaveBeenCalled();
    expect(loadProofs).not.toHaveBeenCalled();
    expect(createTicket).not.toHaveBeenCalled();
  });

  it("does nothing outside local, even with flag-cleanup-tickets on", async () => {
    const { context } = fakeContext();
    const loadProofs = vi.fn(() => Promise.resolve(PROOFS));
    await sweepCleanupTickets(
      context,
      BASE,
      overlayWith({ [TICKETS_FLAG]: true }, "vps"),
      RERUN,
      loadProofs,
    );
    expect(loadProofs).not.toHaveBeenCalled();
    expect(createTicket).not.toHaveBeenCalled();
  });
});

describe("cleanup sweep opens one ticket at a time", () => {
  it("opens a ticket for each planned flag in the planned order, each with its predecessor", async () => {
    plannedFlags("alpha-flag", "beta-flag");
    vi.mocked(findPredecessor).mockResolvedValue(PREDECESSOR);
    const { context } = fakeContext();
    await sweepCleanupTickets(context, BASE, SWEEP_ON(), RERUN, () =>
      Promise.resolve(PROOFS),
    );
    expect(vi.mocked(createTicket).mock.calls.map((call) => call[2])).toEqual([
      "alpha-flag",
      "beta-flag",
    ]);
    expect(createTicket).toHaveBeenCalledWith(
      context,
      BASE,
      "alpha-flag",
      PREDECESSOR,
    );
  });

  it("skips a flag whose ticket already exists, names that ticket, and opens nothing for it", async () => {
    plannedFlags("alpha-flag", "beta-flag");
    vi.mocked(findTicket).mockImplementation(async (_c, _b, flag) =>
      flag === "alpha-flag" ? { number: 8000, url: EXISTING_URL } : undefined,
    );
    const { context, stderr } = fakeContext();
    await sweepCleanupTickets(context, BASE, SWEEP_ON(), RERUN, () =>
      Promise.resolve(PROOFS),
    );
    expect(vi.mocked(createTicket).mock.calls.map((call) => call[2])).toEqual([
      "beta-flag",
    ]);
    expect(stderr).toHaveBeenCalledWith(
      `skipped alpha-flag: a cleanup ticket already exists, ${EXISTING_URL}\n`,
    );
  });

  it("names each skipped flag and its reason on stderr", async () => {
    vi.mocked(planCleanupSweep).mockReturnValue({
      candidates: [],
      skipped: [
        {
          flag: "env-flag",
          reason: "an environment flag gets no cleanup ticket",
        },
      ],
    });
    const { context, stderr } = fakeContext();
    await sweepCleanupTickets(context, BASE, SWEEP_ON(), RERUN, () =>
      Promise.resolve(PROOFS),
    );
    expect(stderr).toHaveBeenCalledWith(
      "skipped env-flag: an environment flag gets no cleanup ticket\n",
    );
    expect(createTicket).not.toHaveBeenCalled();
  });
});

describe("cleanup sweep failures", () => {
  it("stops at the first ticket that cannot open, warns with the command to run again, and opens no later ticket", async () => {
    plannedFlags("alpha-flag", "beta-flag");
    vi.mocked(createTicket).mockRejectedValueOnce(
      new FlagError("gh issue create failed: rate limited."),
    );
    const { context, stderr } = fakeContext();
    await expect(
      sweepCleanupTickets(context, BASE, SWEEP_ON(), RERUN, () =>
        Promise.resolve(PROOFS),
      ),
    ).resolves.toBeUndefined();
    expect(createTicket).toHaveBeenCalledTimes(1);
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        `warning: the cleanup sweep stopped before alpha-flag: gh issue create failed: rate limited.`,
      ),
    );
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        `Run \`harness flag activate ${RERUN} --environment local\` again`,
      ),
    );
  });

  it("rethrows an error that is not a flag error", async () => {
    plannedFlags("alpha-flag");
    vi.mocked(createTicket).mockRejectedValueOnce(new TypeError("boom"));
    const { context } = fakeContext();
    await expect(
      sweepCleanupTickets(context, BASE, SWEEP_ON(), RERUN, () =>
        Promise.resolve(PROOFS),
      ),
    ).rejects.toThrow("boom");
  });
});
