import { describe, expect, it, vi } from "vitest";
import { viewOf, notFound, notLive, type Model } from "./fake-view.js";

vi.mock("./port.js", () => ({
  terminalError: vi.fn((kind: string, message: string, hint?: string) =>
    hint === undefined
      ? { error: { kind, message } }
      : { error: { kind, message, hint } },
  ),
}));

function modelOf(overrides: Partial<Model> = {}): Model {
  return {
    id: "t1",
    state: "live",
    labels: { role: "writer" },
    cwd: "/w",
    argv: ["claude", "--agent", "writer"],
    outliveParent: false,
    output: "",
    sent: [],
    ...overrides,
  };
}

describe("viewOf", () => {
  it("reports the argv the model was started with, as a copy", () => {
    const model = modelOf();
    const view = viewOf(model);

    expect(view.argv).toEqual(["claude", "--agent", "writer"]);
    view.argv?.push("tampered");
    expect(model.argv).toEqual(["claude", "--agent", "writer"]);
  });

  it("reports the argv of a finished terminal too", () => {
    expect(viewOf(modelOf({ state: "finished", exitCode: 0 }))).toEqual({
      id: "t1",
      state: "finished",
      labels: { role: "writer" },
      cwd: "/w",
      argv: ["claude", "--agent", "writer"],
      exitCode: 0,
    });
  });

  it("leaves out the optional fields a model does not have", () => {
    expect(viewOf(modelOf({ argv: ["sh"] }))).toEqual({
      id: "t1",
      state: "live",
      labels: { role: "writer" },
      cwd: "/w",
      argv: ["sh"],
    });
  });
});

describe("notFound and notLive", () => {
  it("names a missing terminal and says how to find its id", () => {
    expect(notFound("t9")).toEqual({
      error: {
        kind: "not-found",
        message: "no terminal t9",
        hint: "check the id with list()",
      },
    });
  });

  it("names a finished terminal and passes the caller's hint through", () => {
    expect(notLive("t9", "start a new one")).toEqual({
      error: {
        kind: "not-live",
        message: "terminal t9 has finished",
        hint: "start a new one",
      },
    });
  });
});
