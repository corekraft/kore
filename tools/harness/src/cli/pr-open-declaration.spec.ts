import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activationOn,
  patternNoneOn,
  renderPrBody,
  stagedReleaseOn,
} from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { testHarness } from "../testing/index.js";
import { readPrBody } from "./pr-open-body.js";
import {
  renderedDeclaration,
  type DeclarationInput,
} from "./pr-open-declaration.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  renderPrBody: vi.fn(),
  patternNoneOn: vi.fn(),
  activationOn: vi.fn(),
  stagedReleaseOn: vi.fn(),
}));
vi.mock("./pr-open-body.js", () => ({
  readPrBody: vi.fn(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
}));

const INPUT: DeclarationInput = {
  pattern: "no-behaviour-change",
  issue: undefined,
  idea: "none",
  expandStep: undefined,
  reason: undefined,
  patternOverride: undefined,
};

function contextOf(options: Record<string, string | boolean> = {}) {
  const { deps } = testHarness();
  const context: CommandContext = { json: false, options, deps };
  return context;
}

beforeEach(() => {
  vi.mocked(readPrBody).mockReset();
  vi.mocked(readPrBody).mockResolvedValue("Summary.");
  vi.mocked(renderPrBody).mockReset();
  vi.mocked(renderPrBody).mockReturnValue({ body: "RENDERED\n", warnings: [] });
  vi.mocked(patternNoneOn).mockReset();
  vi.mocked(patternNoneOn).mockResolvedValue(true);
  vi.mocked(activationOn).mockReset();
  vi.mocked(activationOn).mockResolvedValue(true);
  vi.mocked(stagedReleaseOn).mockReset();
  vi.mocked(stagedReleaseOn).mockResolvedValue(true);
  vi.mocked(bundleMainRoot).mockReset();
  vi.mocked(bundleMainRoot).mockResolvedValue("/main");
});

describe("renderedDeclaration renders the body the reader gives, with the declared pattern", () => {
  it("returns the renderer's body and warnings unchanged", async () => {
    vi.mocked(renderPrBody).mockReturnValue({
      body: "RENDERED\n",
      warnings: ["a warning"],
    });
    expect(await renderedDeclaration(contextOf(), INPUT)).toStrictEqual({
      body: "RENDERED\n",
      warnings: ["a warning"],
    });
  });

  it("reads the body through the body reader from the options and the working tree", async () => {
    const context = contextOf({ body: "Summary.", "body-file": false });
    await renderedDeclaration(context, INPUT);
    expect(readPrBody).toHaveBeenCalledWith(
      { inline: "Summary.", file: false },
      { fs: context.deps.fs, cwd: "/work/tree" },
    );
  });

  it("hands the renderer the body and the declared pattern", async () => {
    await renderedDeclaration(contextOf(), INPUT);
    expect(renderPrBody).toHaveBeenCalledWith({
      body: "Summary.",
      pattern: "no-behaviour-change",
    });
  });
});

describe("renderedDeclaration asks the main checkout about the none pattern only for a none declaration", () => {
  it("reads the none flag from the main checkout for a none declaration", async () => {
    const context = contextOf();
    await renderedDeclaration(context, { ...INPUT, pattern: "none" });
    expect(patternNoneOn).toHaveBeenCalledWith(context.deps.fs, "/main");
    expect(renderPrBody).toHaveBeenCalledWith(
      expect.objectContaining({ pattern: "none", noneOn: true }),
    );
  });

  it("reads no none flag for a named pattern", async () => {
    await renderedDeclaration(contextOf(), INPUT);
    expect(patternNoneOn).not.toHaveBeenCalled();
    expect(renderPrBody).toHaveBeenCalledWith(
      expect.not.objectContaining({ noneOn: expect.anything() }),
    );
  });
});

describe("renderedDeclaration asks the main checkout about the activation pattern only for an activation declaration", () => {
  it("reads the judge-activation flag from the main checkout for an activation declaration", async () => {
    const context = contextOf();
    await renderedDeclaration(context, { ...INPUT, pattern: "activation" });
    expect(activationOn).toHaveBeenCalledWith(context.deps.fs, "/main");
    expect(renderPrBody).toHaveBeenCalledWith(
      expect.objectContaining({ pattern: "activation", activationOn: true }),
    );
  });

  it("reads no activation flag for a named pattern", async () => {
    await renderedDeclaration(contextOf(), INPUT);
    expect(activationOn).not.toHaveBeenCalled();
    expect(renderPrBody).toHaveBeenCalledWith(
      expect.not.objectContaining({ activationOn: expect.anything() }),
    );
  });
});

describe("renderedDeclaration asks the main checkout about the staged-release pattern only for a staged-release declaration", () => {
  it("reads the judge-staged-release flag from the main checkout for a staged-release declaration", async () => {
    const context = contextOf();
    await renderedDeclaration(context, { ...INPUT, pattern: "staged-release" });
    expect(stagedReleaseOn).toHaveBeenCalledWith(context.deps.fs, "/main");
    expect(renderPrBody).toHaveBeenCalledWith(
      expect.objectContaining({
        pattern: "staged-release",
        stagedReleaseOn: true,
      }),
    );
  });

  it("reads no staged-release flag for a named pattern", async () => {
    await renderedDeclaration(contextOf(), INPUT);
    expect(stagedReleaseOn).not.toHaveBeenCalled();
    expect(renderPrBody).toHaveBeenCalledWith(
      expect.not.objectContaining({ stagedReleaseOn: expect.anything() }),
    );
  });
});

describe("renderedDeclaration hands the renderer the declaration it was given and leaves out what was not given", () => {
  it("passes the issue as a number and writes no idea for an idea of none", async () => {
    await renderedDeclaration(contextOf(), { ...INPUT, issue: 746 });
    expect(renderPrBody).toHaveBeenCalledWith({
      body: "Summary.",
      pattern: "no-behaviour-change",
      issue: 746,
    });
  });

  it("passes the idea and the expand step when given", async () => {
    await renderedDeclaration(contextOf(), {
      ...INPUT,
      pattern: "expand-contract",
      idea: "123",
      expandStep: 700,
    });
    expect(renderPrBody).toHaveBeenCalledWith({
      body: "Summary.",
      pattern: "expand-contract",
      idea: "123",
      expandStep: 700,
    });
  });

  it("writes Closes only when the closes flag is given", async () => {
    await renderedDeclaration(contextOf({ closes: true }), {
      ...INPUT,
      issue: 746,
    });
    expect(renderPrBody).toHaveBeenCalledWith(
      expect.objectContaining({ closes: true }),
    );
  });

  it("passes no closes flag when none is given", async () => {
    await renderedDeclaration(contextOf(), INPUT);
    expect(renderPrBody).toHaveBeenCalledWith(
      expect.not.objectContaining({ closes: expect.anything() }),
    );
  });

  it("passes the pattern override so the body records the reason", async () => {
    await renderedDeclaration(contextOf(), {
      ...INPUT,
      patternOverride: "The flag gates the rollout.",
    });
    expect(renderPrBody).toHaveBeenCalledWith(
      expect.objectContaining({
        patternOverride: "The flag gates the rollout.",
      }),
    );
  });

  it("passes no pattern override when none is given", async () => {
    await renderedDeclaration(contextOf(), INPUT);
    expect(renderPrBody).toHaveBeenCalledWith(
      expect.not.objectContaining({ patternOverride: expect.anything() }),
    );
  });
});

describe("renderedDeclaration lets the renderer refuse a declaration", () => {
  it("rejects with the renderer's refusal, so the command reports it", async () => {
    const refusal = new Error("names no expand step");
    vi.mocked(renderPrBody).mockImplementation(() => {
      throw refusal;
    });
    await expect(renderedDeclaration(contextOf(), INPUT)).rejects.toBe(refusal);
  });
});
