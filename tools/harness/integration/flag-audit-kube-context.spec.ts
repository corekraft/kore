import { describe, expect, it } from "vitest";
import { run } from "../src/cli/index.js";
import { activate, provenIdea, repository } from "../src/testing/index.js";

const VPS = "infra/environments/vps/environment.yaml";
const FLAG = "openbao";

const VPS_OVERLAY = JSON.stringify(
  {
    name: "vps",
    kubeContext: "kore-vps",
    production: true,
    features: { [FLAG]: true },
    imageInventory: "audit",
  },
  null,
  2,
);

describe("flag audit reads the vps overlay's kubeContext through the real proof lookup", () => {
  it("passes a true vps flag with a live run recorded under the kubeContext", async () => {
    const h = repository({
      [VPS]: VPS_OVERLAY,
      "docs/ideas/0001-proof.md": provenIdea({
        Flag: FLAG,
        Environment: "kore-vps",
      }),
    });
    expect(await run(["flag", "audit"], h.deps)).toBe(0);
    expect(h.out()).toMatch(/passed/);
    expect(h.err()).toBe("");
  });

  it("fails naming the flag when its only live run is under another environment", async () => {
    const h = repository({
      [VPS]: VPS_OVERLAY,
      "docs/ideas/0001-proof.md": provenIdea({
        Flag: FLAG,
        Environment: "k3d-kore-local",
      }),
    });
    expect(await run(["flag", "audit"], h.deps)).toBe(1);
    expect(h.err()).toMatch(new RegExp(FLAG));
  });
});

const pathOf = (environment: string) =>
  `infra/environments/${environment}/environment.yaml`;

function overlayFiles(
  contexts: Record<string, string>,
  flagged: string[],
  on: boolean,
  recorded: string,
): Record<string, string> {
  const overlays = Object.entries(contexts).map(([name, kubeContext]) => [
    pathOf(name),
    JSON.stringify(
      {
        name,
        kubeContext,
        features: { [FLAG]: on && flagged.includes(name) },
      },
      null,
      2,
    ),
  ]);
  return {
    ...Object.fromEntries(overlays),
    "docs/ideas/0001-proof.md": provenIdea({
      Flag: FLAG,
      Environment: recorded,
    }),
  };
}

const AMBIGUOUS = [
  {
    case: "a kubeContext that is the name of a different overlay",
    contexts: { local: "k3d-kore-local", vps: "local" },
    recorded: "local",
    refused: ["vps"],
  },
  {
    case: "a kubeContext that vps shares with local",
    contexts: { local: "k3d-kore-local", vps: "k3d-kore-local" },
    recorded: "k3d-kore-local",
    refused: ["vps"],
  },
  {
    case: "a kubeContext that two overlays set",
    contexts: { vps: "kore-vps", "vps-copy": "kore-vps" },
    recorded: "kore-vps",
    refused: ["vps", "vps-copy"],
  },
  {
    case: "a kubeContext that is the unset text REQUIRED",
    contexts: { "managed-example": "REQUIRED" },
    recorded: "REQUIRED",
    refused: ["managed-example"],
  },
];

describe.each(AMBIGUOUS)(
  "flag audit and flag activate add no second name for $case",
  ({ contexts, recorded, refused }) => {
    it("audit fails each overlay that rests only on that run", async () => {
      const h = repository(overlayFiles(contexts, refused, true, recorded));
      expect(await run(["flag", "audit"], h.deps)).toBe(1);
      expect(
        [...h.err().matchAll(/Flag openbao is on in ([a-z-]+) /g)].map(
          (match) => match[1],
        ),
      ).toEqual(refused);
    });

    it.each(refused)(
      "activate refuses %s and leaves its overlay unchanged",
      async (environment) => {
        const files = overlayFiles(contexts, refused, false, recorded);
        const h = repository(files);
        expect(await run(activate(FLAG, environment), h.deps)).toBe(1);
        expect(await h.deps.fs.readFile(`/repo/${pathOf(environment)}`)).toBe(
          files[pathOf(environment)],
        );
      },
    );
  },
);

describe("flag activate counts a kore-vps live run for vps", () => {
  it("turns the flag on in vps when no other overlay claims kore-vps", async () => {
    const h = repository(
      overlayFiles(
        { local: "k3d-kore-local", vps: "kore-vps" },
        [],
        false,
        "kore-vps",
      ),
    );
    expect(await run(activate(FLAG, "vps"), h.deps)).toBe(0);
    expect(h.out()).toBe(
      `Flag ${FLAG} is on in vps; proof: docs/ideas/0001-proof.md\n`,
    );
  });
});
