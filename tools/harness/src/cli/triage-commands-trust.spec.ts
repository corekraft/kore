import { beforeEach, describe, expect, it, vi } from "vitest";
import { markerAuthorsOn } from "../decision/index.js";
import { contextWith } from "./command-support.js";
import { triageCommands } from "./triage-commands.js";
import { trustedIssueComments } from "./marker-author-reads.js";
import { markerTrustOf } from "./poll-helpers.js";
import { githubTriagePorts, runTriage } from "../triage/index.js";

vi.mock("../decision/index.js", () => ({
  decisionCharterMatcherOn: vi.fn(() => Promise.resolve(false)),
  markerAuthorsOn: vi.fn(),
  ownerPageGateOn: vi.fn(() => Promise.resolve(false)),
}));
vi.mock("../flag/index.js", () => ({ FlagError: class extends Error {} }));
vi.mock("../triage/index.js", () => ({
  TriageError: class extends Error {},
  githubTriagePorts: vi.fn(),
  loopTriageOn: vi.fn(() => Promise.resolve(true)),
  repositoryOf: vi.fn(() => Promise.resolve("corekraft/kore")),
  runTriage: vi.fn(() => Promise.resolve([])),
  sessionPorts: vi.fn(() => ({})),
}));
vi.mock("../sender/index.js", () => ({
  formatSender: vi.fn(() => "sender: triage run"),
  senderFrom: vi.fn(() => ({ role: "lead" })),
}));
vi.mock("./marker-author-reads.js", () => ({
  trustedIssueComments: vi.fn(),
}));
vi.mock("./poll-helpers.js", () => ({ markerTrustOf: vi.fn() }));

const TRUST = { owner: "junners" };

function context(stderr = vi.fn()) {
  const stdout = vi.fn();
  return contextWith({
    root: () => Promise.resolve("/repo"),
    fs: {},
    env: {},
    runner: { run: vi.fn() },
    stdout,
    stderr,
  });
}

async function runCommand(ctx: ReturnType<typeof context>) {
  return triageCommands["run"]?.run(ctx);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(githubTriagePorts).mockReturnValue({
    comments: vi.fn(() => Promise.resolve(["gh body"])),
    repositoryLabels: vi.fn(() => Promise.resolve([])),
  } as never);
  vi.mocked(runTriage).mockResolvedValue([]);
});

describe("triage run with marker-known-authors on", () => {
  it("gives the triage its comments from the trusted read, not from gh", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);
    vi.mocked(markerTrustOf).mockResolvedValue({ value: TRUST });
    vi.mocked(trustedIssueComments).mockResolvedValue({
      value: [
        {
          body: "trusted notice",
          id: 1,
          url: "u",
          createdAt: "t",
          login: "kore-writer[bot]",
          author: { login: "kore-writer[bot]", type: "Bot" },
        },
      ],
    });

    await runCommand(context());

    const ports = vi.mocked(runTriage).mock.calls[0]?.[0];
    await expect(ports?.comments(12)).resolves.toEqual(["trusted notice"]);
    expect(trustedIssueComments).toHaveBeenCalledWith(
      expect.anything(),
      "corekraft/kore",
      12,
      TRUST,
    );
  });

  it("refuses with the authors' read error, naming the issue, when a comment's author cannot be read", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);
    vi.mocked(markerTrustOf).mockResolvedValue({ value: TRUST });
    vi.mocked(trustedIssueComments).mockResolvedValue({
      error: "the comments carry no author field",
    });

    await runCommand(context());

    const ports = vi.mocked(runTriage).mock.calls[0]?.[0];
    await expect(ports?.comments(12)).rejects.toThrow(/#12.*no author field/);
  });
});

describe("triage run with marker-known-authors off", () => {
  it("reads the comments from gh, as before", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(false);
    vi.mocked(markerTrustOf).mockResolvedValue({ value: undefined });

    await runCommand(context());

    const ports = vi.mocked(runTriage).mock.calls[0]?.[0];
    await expect(ports?.comments(12)).resolves.toEqual(["gh body"]);
    expect(trustedIssueComments).not.toHaveBeenCalled();
  });
});

describe("triage run refuses when the trust cannot be read", () => {
  it("writes the error to stderr and runs no triage", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);
    vi.mocked(markerTrustOf).mockResolvedValue({ error: "no ownerLogin" });
    const stderr = vi.fn();

    await expect(runCommand(context(stderr))).resolves.toBe(1);
    expect(runTriage).not.toHaveBeenCalled();
    expect(stderr).toHaveBeenCalledWith("no ownerLogin\n");
  });
});
