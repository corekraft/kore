import { beforeEach, describe, expect, it, vi } from "vitest";
import { bundleMainRoot, type CliDeps } from "../runtime/index.js";
import { activationOn } from "./activation-flag.js";
import { declarationOf } from "./declaration-gate.js";
import { patternNoneOn } from "./pattern-none-flag.js";

vi.mock("../runtime/index.js", () => ({ bundleMainRoot: vi.fn() }));
vi.mock("./activation-flag.js", () => ({ activationOn: vi.fn() }));
vi.mock("./pattern-none-flag.js", () => ({ patternNoneOn: vi.fn() }));

const deps = { fs: {} } as CliDeps;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(bundleMainRoot).mockResolvedValue("/main");
  vi.mocked(patternNoneOn).mockResolvedValue(false);
});

describe("declarationOf refuses the activation pattern while judge-activation is off", () => {
  it("refuses Safety pattern: activation as an unknown pattern", async () => {
    vi.mocked(activationOn).mockResolvedValue(false);

    const declared = await declarationOf(
      deps,
      "Safety pattern: activation\nIdea: 0187",
    );

    expect(declared).toMatchObject({ ok: false });
    expect(JSON.stringify(declared)).toContain(
      'Unknown safety pattern \\"activation\\"',
    );
  });

  it("reads judge-activation from the main checkout, not the session's", async () => {
    vi.mocked(activationOn).mockResolvedValue(false);

    await declarationOf(deps, "Safety pattern: activation\nIdea: 0187");

    expect(activationOn).toHaveBeenCalledWith(deps.fs, "/main");
  });
});

describe("declarationOf accepts the activation pattern while judge-activation is on", () => {
  it("passes Safety pattern: activation through as the activation pattern", async () => {
    vi.mocked(activationOn).mockResolvedValue(true);

    expect(
      await declarationOf(deps, "Safety pattern: activation\nIdea: 0187"),
    ).toMatchObject({ ok: true, pattern: "activation", idea: "0187" });
  });
});

describe("declarationOf reads no activation flag for another pattern", () => {
  it("passes feature-flagged and reads judge-activation for nothing", async () => {
    vi.mocked(activationOn).mockResolvedValue(false);

    expect(
      await declarationOf(deps, "Safety pattern: feature-flagged\nIdea: 0187"),
    ).toMatchObject({ ok: true, pattern: "feature-flagged" });
    expect(activationOn).not.toHaveBeenCalled();
  });
});
