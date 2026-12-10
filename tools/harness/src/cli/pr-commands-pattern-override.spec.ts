import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrBody } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { failed, repoOf } from "./judge-shared.js";
import { prOpenRun } from "./pr-commands.js";
import { renderedDeclaration } from "./pr-open-declaration.js";
import { gatedBody } from "./pr-open-prepare.js";
import { fixture, REQUIRED } from "./pr-open-support.js";

vi.mock("./judge-shared.js", () => ({
  failed: vi.fn<(context: CommandContext, error: unknown) => number>(),
  repoOf: vi.fn<(context: CommandContext) => Promise<string>>(),
}));
vi.mock("./pr-open-report.js", () => ({
  reportOpened: vi.fn(() => Promise.resolve(undefined)),
}));
vi.mock("./pr-open-prepare.js", () => ({
  gatedBody: vi.fn(),
}));
vi.mock("./pr-open-declaration.js", () => ({
  renderedDeclaration:
    vi.fn<(context: CommandContext, input: unknown) => Promise<PrBody>>(),
}));
vi.mock("./pr-check-command.js", () => ({
  prCheckCommand: {},
}));
vi.mock("./pr-checks-command.js", () => ({
  prChecksRun: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(gatedBody).mockReset();
  vi.mocked(gatedBody).mockImplementation((_context, input) =>
    Promise.resolve({ body: `SIGNED\n${input.body}`, repo: "corekraft/kore" }),
  );
  vi.mocked(repoOf).mockResolvedValue("corekraft/kore");
  vi.mocked(renderedDeclaration).mockReset();
  vi.mocked(renderedDeclaration).mockResolvedValue({
    body: "RENDERED\n",
    warnings: [],
  });
  vi.mocked(failed).mockReset();
  vi.mocked(failed).mockReturnValue(1);
});

describe("harness pr open hands the ticket's issue and the override to the gate that checks the pattern", () => {
  it("hands the gate the issue as a number and the override as given", async () => {
    const f = fixture({
      ...REQUIRED,
      issue: "4361",
      "pattern-override": "The flag gates the rollout.",
    });
    await prOpenRun(f.context);
    expect(gatedBody).toHaveBeenCalledWith(
      f.context,
      expect.objectContaining({
        issue: 4361,
        patternOverride: "The flag gates the rollout.",
      }),
    );
  });

  it("hands the gate no issue when the PR names none, so no ticket is read", async () => {
    const f = fixture(REQUIRED);
    await prOpenRun(f.context);
    expect(gatedBody).toHaveBeenCalledWith(
      f.context,
      expect.not.objectContaining({ issue: expect.anything() }),
    );
  });
});

describe("harness pr open hands the pattern override to the declaration, which writes it into the body", () => {
  it("hands the declaration the pattern override as given", async () => {
    const f = fixture({
      ...REQUIRED,
      "pattern-override": "The flag gates the rollout.",
    });
    await prOpenRun(f.context);
    expect(renderedDeclaration).toHaveBeenCalledWith(
      f.context,
      expect.objectContaining({
        patternOverride: "The flag gates the rollout.",
      }),
    );
  });

  it("hands the declaration an empty override as empty, so the renderer refuses it rather than dropping it", async () => {
    const f = fixture({ ...REQUIRED, "pattern-override": "" });
    await prOpenRun(f.context);
    expect(renderedDeclaration).toHaveBeenCalledWith(
      f.context,
      expect.objectContaining({ patternOverride: "" }),
    );
  });

  it("hands the declaration no pattern override when none is given", async () => {
    const f = fixture(REQUIRED);
    await prOpenRun(f.context);
    expect(renderedDeclaration).toHaveBeenCalledWith(
      f.context,
      expect.not.objectContaining({ patternOverride: expect.anything() }),
    );
  });

  it("passes the rendered body that carries the override on to the gate", async () => {
    vi.mocked(renderedDeclaration).mockResolvedValue({
      body: "Pattern override: The flag gates the rollout.\n",
      warnings: [],
    });
    const f = fixture({
      ...REQUIRED,
      "pattern-override": "The flag gates the rollout.",
    });
    await prOpenRun(f.context);
    expect(gatedBody).toHaveBeenCalledWith(
      f.context,
      expect.objectContaining({
        body: "Pattern override: The flag gates the rollout.\n",
      }),
    );
  });
});
