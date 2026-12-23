import { describe, expect, it, vi } from "vitest";
import { renderPrBody } from "./pr-body.js";

vi.mock("./declaration.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./declaration.js")>()),
  reasonFault: vi.fn<(reason: string) => string | undefined>(),
}));

const RELEASE = "infra/environments/nonprod/services/undercurrent.release.json";

const render = (overrides: Record<string, unknown>) =>
  renderPrBody({
    body: `Prod render: byte-identical\nRevert: ${RELEASE}`,
    pattern: "staged-release",
    stagedReleaseOn: true,
    ...overrides,
  });

describe("renderPrBody declares staged-release behind the judge-staged-release flag", () => {
  it("ends the body with the Safety pattern line while the flag is on", () => {
    expect(render({}).body).toBe(
      `Prod render: byte-identical\nRevert: ${RELEASE}\n\nSafety pattern: staged-release\n`,
    );
  });

  it("refuses staged-release while the flag is off, and names the flag and the activation command", () => {
    expect(() => render({ stagedReleaseOn: false })).toThrow(
      "judge-staged-release",
    );
    expect(() => render({ stagedReleaseOn: false })).toThrow(
      "harness flag activate",
    );
  });

  it("refuses staged-release when no flag state is given, as while the flag is off", () => {
    expect(() => render({ stagedReleaseOn: undefined })).toThrow(
      "judge-staged-release",
    );
  });
});
