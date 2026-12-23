import { describe, expect, it, vi } from "vitest";
import { readAppFlags } from "./app-flag-declarations.js";
import { featureGatesOf } from "./feature-gates.js";
import type { BaseOverlay } from "./hints.js";
import { gateTextsOf } from "./manifest-source.js";
import { overlayEditGatesOf } from "./overlay-edit-sources.js";

vi.mock("./app-flag-declarations.js");
vi.mock("./manifest-source.js");
vi.mock("./overlay-edit-sources.js");

const TEXTS = { before: new Map(), after: new Map() };
const refusal = (app: string) => ({
  flag: `${app}.cart`,
  environment: "nonprod",
  reason: "no",
});

const gatesWith = (
  environment: string,
  features: BaseOverlay["features"],
  refused = [refusal("shop"), refusal("desk")],
) => {
  vi.mocked(gateTextsOf).mockResolvedValue(TEXTS);
  vi.mocked(overlayEditGatesOf).mockResolvedValue({});
  vi.mocked(readAppFlags).mockResolvedValue({ off: [], refused });
  return featureGatesOf(
    [{ environment, features }],
    vi.fn(),
    "corekraft/kore",
    { baseSha: "base", headSha: "head" },
    [],
  );
};

const ON = { "judge-app-flag-refusals": true };

describe("featureGatesOf refuses app flags only while judge-app-flag-refusals is on", () => {
  it.each([
    ["is off", "local", { "judge-app-flag-refusals": false }],
    ["is not declared", "local", {}],
    ["cannot be read", "local", null],
    ["is on in another environment only", "nonprod", ON],
  ])("reads no app flag when the flag %s", async (_, environment, features) => {
    expect(await gatesWith(environment, features)).toEqual(TEXTS);
    expect(readAppFlags).not.toHaveBeenCalled();
  });

  it("names each refused flag and its reason when the flag is on in the local overlay", async () => {
    expect(await gatesWith("local", ON)).toEqual({
      ...TEXTS,
      appFlagRefusal:
        "shop.cart in nonprod is refused: no; desk.cart in nonprod is refused: no",
    });
  });

  it("adds nothing when the reading refuses no flag", async () => {
    expect(await gatesWith("local", ON, [])).toEqual(TEXTS);
  });
});
