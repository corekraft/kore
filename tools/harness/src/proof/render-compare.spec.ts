import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProofError } from "./error.js";
import { splitObjects, type RenderObject } from "./objects.js";
import { compareRenders } from "./render-compare.js";

vi.mock("./objects.js", () => ({
  splitObjects: vi.fn(),
}));

/** The render labels are opaque here: the mocked parser decides what each one holds. */
const OFF = "flag-off render";
const MAIN = "main render";

/** One fixed object, so each test states the objects a render holds and nothing is parsed. */
function object(kind: string, name: string, text: string): RenderObject {
  return { kind, namespace: "kore", name, text };
}

const APP_ONE = object("ConfigMap", "app", "app one");
const APP_TWO = object("ConfigMap", "app", "app two");
const CACHE_ONE = object("ConfigMap", "cache", "cache one");
const CACHE_TWO = object("ConfigMap", "cache", "cache two");
const WEB = object("Service", "web", "web service");

/** Makes the mocked parser return the given objects for each render, and fail on any other input. */
function rendersHold(off: RenderObject[], main: RenderObject[]): void {
  vi.mocked(splitObjects).mockImplementation((render) => {
    if (render === OFF) {
      return off;
    }
    if (render === MAIN) {
      return main;
    }
    throw new Error(`The spec parsed an unexpected render: ${render}`);
  });
}

describe("compareRenders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reports identical when the flag-off render matches main byte for byte", () => {
    expect(compareRenders(MAIN, MAIN)).toEqual({ identical: true });
  });

  it("names the changed object by kind, namespace and name", () => {
    rendersHold([APP_TWO, WEB], [APP_ONE, WEB]);

    expect(compareRenders(OFF, MAIN)).toEqual({
      identical: false,
      change: "changed",
      object: { kind: "ConfigMap", namespace: "kore", name: "app" },
    });
  });

  it("names an object that main renders and the flag-off render lacks as missing", () => {
    rendersHold([APP_ONE], [APP_ONE, WEB]);

    expect(compareRenders(OFF, MAIN)).toEqual({
      identical: false,
      change: "missing",
      object: { kind: "Service", namespace: "kore", name: "web" },
    });
  });

  it("names an object the flag-off render adds beyond main as added", () => {
    rendersHold([APP_ONE, WEB], [APP_ONE]);

    expect(compareRenders(OFF, MAIN)).toEqual({
      identical: false,
      change: "added",
      object: { kind: "Service", namespace: "kore", name: "web" },
    });
  });

  it("names the first object out of order when the same objects come in another order", () => {
    rendersHold([WEB, APP_ONE], [APP_ONE, WEB]);

    expect(compareRenders(OFF, MAIN)).toEqual({
      identical: false,
      change: "moved",
      object: { kind: "Service", namespace: "kore", name: "web" },
    });
  });

  it("names the first changed object when several differ, in the flag-off render's order", () => {
    rendersHold([APP_TWO, CACHE_TWO], [APP_ONE, CACHE_ONE]);

    expect(compareRenders(OFF, MAIN)).toMatchObject({
      change: "changed",
      object: { name: "app" },
    });
  });

  it("reports a bug in the comparison, as a plain error with both renders to report, when the renders differ but no object does", () => {
    rendersHold([APP_ONE], [APP_ONE]);

    const error = thrownBy(() => compareRenders(OFF, MAIN));

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ProofError);
    expect((error as Error).message).toMatch(
      /bug in compareRenders or splitObjects/,
    );
    expect((error as Error).message).toMatch(/Report it with both renders/);
  });
});

/** The error a function throws, or undefined when it returns normally. */
function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}
