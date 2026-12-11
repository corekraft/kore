import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps, CommandContext } from "../runtime/index.js";
import {
  createTicket,
  findPredecessor,
  findTicket,
} from "./cleanup-ticket-issue.js";
import { exitAfterCleanupTicket } from "./cleanup-ticket-activation.js";
import { parseManifest, readManifestText } from "./manifest.js";
import { FlagError } from "./overlay.js";
import type { Overlay } from "./overlay.js";

vi.mock("./cleanup-ticket-issue.js", () => ({
  createTicket: vi.fn(),
  findPredecessor: vi.fn(),
  findTicket: vi.fn(),
}));

vi.mock("./manifest.js", () => ({
  parseManifest: vi.fn(),
  readManifestText: vi.fn(),
}));

const FLAG = "ingress-agentgateway";
const BASE = "/repo";
const TICKET_FLAG = "flag-cleanup-tickets";
const TICKET_URL = "https://github.com/corekraft/kore/issues/9001";
const PREDECESSOR = {
  number: 9000,
  url: "https://github.com/corekraft/kore/issues/9000",
  title: "Retire flag ingress-old: delete its off path",
};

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

const TICKETS_ON = () => overlayWith({ [TICKET_FLAG]: true, [FLAG]: true });

function fakeContext() {
  const stderr = vi.fn();
  const deps = { fs: {}, stderr } as unknown as CliDeps;
  const context = {
    json: false,
    options: {},
    deps,
  } satisfies CommandContext;
  return { context, stderr };
}

function kindOf(kind: "feature" | "environment" | "harness") {
  vi.mocked(parseManifest).mockReturnValue([
    { name: FLAG, kind, applies: ["local"] } as never,
  ]);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readManifestText).mockResolvedValue("");
  kindOf("feature");
  vi.mocked(findTicket).mockResolvedValue(undefined);
  vi.mocked(findPredecessor).mockResolvedValue(undefined);
  vi.mocked(createTicket).mockResolvedValue({
    number: 9001,
    url: TICKET_URL,
  });
});

describe("cleanup ticket on activation", () => {
  it("opens no ticket for a flag activated in an environment other than local", async () => {
    const { context } = fakeContext();
    await exitAfterCleanupTicket(
      context,
      BASE,
      FLAG,
      overlayWith({ [TICKET_FLAG]: true, [FLAG]: true }, "vps"),
    );
    expect(findTicket).not.toHaveBeenCalled();
    expect(createTicket).not.toHaveBeenCalled();
  });

  it("opens no ticket while flag-cleanup-tickets is off in the local overlay", async () => {
    const { context } = fakeContext();
    await exitAfterCleanupTicket(
      context,
      BASE,
      FLAG,
      overlayWith({ [TICKET_FLAG]: false, [FLAG]: true }),
    );
    expect(findTicket).not.toHaveBeenCalled();
    expect(createTicket).not.toHaveBeenCalled();
  });

  it("reads no file while flag-cleanup-tickets is off, so a file system without a directory read still turns a flag on", async () => {
    const { context } = fakeContext();
    await expect(
      exitAfterCleanupTicket(
        context,
        BASE,
        FLAG,
        overlayWith({ [FLAG]: true }),
      ),
    ).resolves.toBe(0);
    expect(readManifestText).not.toHaveBeenCalled();
    expect(findTicket).not.toHaveBeenCalled();
  });

  it("opens no ticket for an environment flag", async () => {
    kindOf("environment");
    const { context } = fakeContext();
    await exitAfterCleanupTicket(context, BASE, FLAG, TICKETS_ON());
    expect(createTicket).not.toHaveBeenCalled();
  });

  it("opens one ticket for a feature or harness flag turned on in local, with its predecessor", async () => {
    vi.mocked(findPredecessor).mockResolvedValue(PREDECESSOR);
    const { context, stderr } = fakeContext();
    await exitAfterCleanupTicket(context, BASE, FLAG, TICKETS_ON());
    expect(createTicket).toHaveBeenCalledTimes(1);
    expect(createTicket).toHaveBeenCalledWith(context, BASE, FLAG, PREDECESSOR);
    expect(stderr).not.toHaveBeenCalled();
  });

  it("opens a harness flag's ticket like a feature flag's", async () => {
    kindOf("harness");
    const { context } = fakeContext();
    await exitAfterCleanupTicket(context, BASE, FLAG, TICKETS_ON());
    expect(createTicket).toHaveBeenCalledTimes(1);
  });

  it("opens no second ticket when the flag already has one", async () => {
    vi.mocked(findTicket).mockResolvedValue({
      number: 9001,
      url: TICKET_URL,
    });
    const { context } = fakeContext();
    await exitAfterCleanupTicket(context, BASE, FLAG, TICKETS_ON());
    expect(createTicket).not.toHaveBeenCalled();
  });
});

describe("cleanup ticket failures on activation", () => {
  it("warns with the command to run again when the ticket cannot open, and the activation stands", async () => {
    vi.mocked(createTicket).mockRejectedValue(
      new FlagError(
        "gh issue create failed: HTTP 403. Check `gh auth status`, then rerun the same command.",
      ),
    );
    const { context, stderr } = fakeContext();
    await expect(
      exitAfterCleanupTicket(context, BASE, FLAG, TICKETS_ON()),
    ).resolves.toBe(0);
    const warning = String(stderr.mock.calls[0]?.[0]);
    expect(warning).toMatch(/^warning: the cleanup ticket for /);
    expect(warning).toContain(
      `harness flag activate ${FLAG} --environment local`,
    );
    expect(warning).toContain("The activation stands.");
  });

  it("warns the same way when the predecessor lookup cannot run", async () => {
    vi.mocked(findPredecessor).mockRejectedValue(
      new FlagError("gh issue list failed: rate limited."),
    );
    const { context, stderr } = fakeContext();
    await exitAfterCleanupTicket(context, BASE, FLAG, TICKETS_ON());
    expect(createTicket).not.toHaveBeenCalled();
    expect(String(stderr.mock.calls[0]?.[0])).toContain(
      `harness flag activate ${FLAG} --environment local`,
    );
  });

  it("rethrows an error that is not a ticket failure, so it is not hidden as a warning", async () => {
    vi.mocked(createTicket).mockRejectedValue(new Error("spawn gh ENOENT"));
    const { context, stderr } = fakeContext();
    await expect(
      exitAfterCleanupTicket(context, BASE, FLAG, TICKETS_ON()),
    ).rejects.toThrow("spawn gh ENOENT");
    expect(stderr).not.toHaveBeenCalled();
  });
});
