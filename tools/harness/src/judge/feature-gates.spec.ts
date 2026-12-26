import { describe, expect, it, vi } from "vitest";
import { readAppFlags } from "./app-flag-declarations.js";
import { featureGatesOf } from "./feature-gates.js";
import { overlayEditGatesOf } from "./overlay-edit-sources.js";
import { overlayLayersOn } from "./overlay-layers-flag.js";
import { file } from "./tooling.fixtures.js";

vi.mock("./app-flag-declarations.js");
vi.mock("./overlay-edit-sources.js");
vi.mock("./overlay-layers-flag.js");

const OVERLAYS = [{ environment: "local", features: {} }];
const NONPROD = file("infra/environments/nonprod/flags/shop.json");
const OTHERS = [
  file("infra/activations.yaml"),
  file("infra/environments/prod/flags/shop.json"),
  file("tools/harness/src/judge/shop.spec.ts"),
];
const refusal = (app: string) => ({
  flag: `${app}.cart`,
  environment: "nonprod",
  reason: "no",
  form: "undeclared" as const,
  file: `infra/environments/nonprod/flags/${app}.json`,
});

const gates = (on: boolean, refused = [refusal("shop"), refusal("desk")]) => {
  vi.mocked(overlayEditGatesOf).mockResolvedValue({});
  vi.mocked(overlayLayersOn).mockReturnValue(on);
  vi.mocked(readAppFlags).mockResolvedValue({ off: [], refused });
  return featureGatesOf(
    OVERLAYS,
    vi.fn(),
    "corekraft/kore",
    { baseSha: "base", headSha: "head" },
    [NONPROD, ...OTHERS],
  );
};

describe("featureGatesOf refuses app flags only while judge-app-flag-refusals is on", () => {
  it("reads no app flag while the harness flag is off", async () => {
    expect(await gates(false)).toEqual({});
    expect(readAppFlags).not.toHaveBeenCalled();
    expect(overlayLayersOn).toHaveBeenCalledWith(
      OVERLAYS,
      "judge-app-flag-refusals",
    );
  });

  it("gives the reading the nonprod app flag files only, so the activation entry and other files stay as they are", async () => {
    await gates(true);
    expect(readAppFlags).toHaveBeenCalledWith(
      expect.objectContaining({ files: [NONPROD] }),
    );
  });

  it("gives the hints each refused flag with its reason, form and file", async () => {
    expect(await gates(true)).toEqual({
      appFlagRefusals: [refusal("shop"), refusal("desk")],
    });
  });

  it("adds nothing when the reading refuses no flag", async () => {
    expect(await gates(true, [])).toEqual({});
  });
});
