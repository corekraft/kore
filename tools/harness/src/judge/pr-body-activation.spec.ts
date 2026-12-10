import { describe, expect, it, vi } from "vitest";
import { renderPrBody } from "./pr-body.js";

vi.mock("./declaration.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./declaration.js")>()),
  reasonFault: vi.fn<(reason: string) => string | undefined>(),
}));

const render = (overrides: Record<string, unknown>) =>
  renderPrBody({
    body: "Turn the judge flag on in production.",
    pattern: "activation",
    activationOn: true,
    ...overrides,
  });

describe("renderPrBody declares activation behind the judge-activation flag", () => {
  it("ends the body with the Safety pattern line, and no Reason line", () => {
    expect(render({}).body).toBe(
      "Turn the judge flag on in production.\n\nSafety pattern: activation\n",
    );
  });

  it("writes the Refs line above the Safety pattern line when an issue is given", () => {
    expect(render({ issue: 4578 }).body).toBe(
      "Turn the judge flag on in production.\n\nRefs #4578\nSafety pattern: activation\n",
    );
  });

  it("refuses activation as an unknown pattern while the flag is off", () => {
    expect(() => render({ activationOn: false })).toThrow(
      'Unknown safety pattern "activation"',
    );
  });

  it("refuses activation as an unknown pattern when no flag state is given", () => {
    expect(() => render({ activationOn: undefined })).toThrow(
      'Unknown safety pattern "activation"',
    );
  });

  it("refuses --reason on activation, as on every pattern but none", () => {
    expect(() => render({ reason: "A reason." })).toThrow(
      "--reason applies only to none",
    );
  });

  it("does not let the activation flag declare none", () => {
    expect(() =>
      render({
        pattern: "none",
        reason: "No pattern fits.",
        noneOn: false,
      }),
    ).toThrow('Unknown safety pattern "none"');
  });
});
