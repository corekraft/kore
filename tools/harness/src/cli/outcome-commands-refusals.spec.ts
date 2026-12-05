import { beforeEach, describe, expect, it, vi } from "vitest";
import { IdeaError } from "../idea/index.js";
import { parseOutcome, recordOutcome } from "../outcome/index.js";
import { openLedger } from "./ledger-commands.js";
import { outcomeCommands } from "./outcome-commands.js";
import {
  RECORD_FLAGS,
  context,
  resetOutcomeDefaults,
} from "./outcome-commands-support.js";

vi.mock("../idea/index.js", () => ({
  IdeaError: class extends Error {},
  IdeaRepository: vi.fn(function () {
    return { get: () => Promise.resolve({}) };
  }),
}));
vi.mock("../outcome/index.js", () => ({
  labelFor: vi.fn(),
  parseOutcome: vi.fn(),
  proofProvenance: vi.fn(),
  recordOutcome: vi.fn(),
}));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./outcome-provenance.js", () => ({ provenancePorts: vi.fn() }));
vi.mock("./authored-comments.js", () => ({
  MARKER_AUTHORS_HELP: "help text",
  authoredCommentsOf: vi.fn(),
}));

beforeEach(resetOutcomeDefaults);

describe("outcome record refusals", () => {
  it("refuses a missing --idea before any repository or ledger work", async () => {
    const { ctx, deps } = context({ ...RECORD_FLAGS, idea: "  " });
    expect(await outcomeCommands.record?.run(ctx)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      "Missing --idea; run `harness outcome record --idea <number or slug>`, or `harness idea list` to see the ideas.\n",
    );
    expect(recordOutcome).not.toHaveBeenCalled();
  });

  it("prints the error as JSON as well when --json is set", async () => {
    const { ctx, deps } = context({ ...RECORD_FLAGS, idea: "" }, true);
    expect(await outcomeCommands.record?.run(ctx)).toBe(1);
    const message =
      "Missing --idea; run `harness outcome record --idea <number or slug>`, or `harness idea list` to see the ideas.";
    expect(deps.stderr).toHaveBeenCalledWith(
      `${JSON.stringify({ error: message })}\n${message}\n`,
    );
  });

  it("fails before any write when the ledger cannot be opened", async () => {
    const { ctx, deps } = context(RECORD_FLAGS);
    vi.mocked(openLedger).mockResolvedValue({ error: "no ledger here" });
    expect(await outcomeCommands.record?.run(ctx)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith("no ledger here\n");
    expect(recordOutcome).not.toHaveBeenCalled();
  });

  it("names the failure to find the repository root, and writes nothing", async () => {
    const { ctx, deps } = context(RECORD_FLAGS);
    deps.root.mockRejectedValue(new Error("no repository above /tmp"));
    expect(await outcomeCommands.record?.run(ctx)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith("no repository above /tmp\n");
    expect(recordOutcome).not.toHaveBeenCalled();
  });

  it("rethrows an error that is not an IdeaError", async () => {
    const { ctx } = context(RECORD_FLAGS);
    vi.mocked(parseOutcome).mockImplementation(() => {
      throw new TypeError("bug");
    });
    await expect(outcomeCommands.record?.run(ctx)).rejects.toThrow(
      new TypeError("bug"),
    );
  });

  it("reports a parse refusal as an IdeaError message and exit 1", async () => {
    const { ctx, deps } = context(RECORD_FLAGS);
    vi.mocked(parseOutcome).mockImplementation(() => {
      throw new IdeaError("Missing --kind; pass one of experiment.");
    });
    expect(await outcomeCommands.record?.run(ctx)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      "Missing --kind; pass one of experiment.\n",
    );
  });
});
