import { describe, expect, it, vi } from "vitest";
import { run } from "./index.js";

const fakes = vi.hoisted(() => ({ dispatch: vi.fn() }));

vi.mock("./cli.js", () => ({ run: fakes.dispatch }));

describe("cli barrel", () => {
  it("exposes the dispatcher as the domain's entry point, unchanged", () => {
    expect(run).toBe(fakes.dispatch);
  });
});
