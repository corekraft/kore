import { describe, expect, it } from "vitest";
import { run } from "../src/cli/index.js";
import {
  activate,
  MANIFEST,
  provenIdea,
  repository,
} from "../src/testing/index.js";

const FLAG = "openbao";

const pathOf = (environment: string) =>
  `infra/environments/${environment}/environment.yaml`;

const overlayText = (
  name: string,
  kubeContext: string,
  features: Record<string, boolean>,
  production = false,
) =>
  JSON.stringify(
    { name, kubeContext, production, features, imageInventory: "audit" },
    null,
    2,
  );

const manifestFor = (applies: string[]) =>
  JSON.stringify({ flags: [{ name: FLAG, kind: "feature", applies }] });

interface Setup {
  recorded: string;
  contexts?: Record<string, string>;
  flagged?: string[];
}

function setup({
  recorded,
  contexts = { local: "k3d-kore-local", vps: "kore-vps" },
  flagged = [],
}: Setup): Record<string, string> {
  const all = { local: "k3d-kore-local", ...contexts };
  const overlays = Object.entries(all).map(([name, kubeContext]) => [
    pathOf(name),
    overlayText(
      name,
      kubeContext,
      { [FLAG]: flagged.includes(name) },
      name === "vps",
    ),
  ]);
  return {
    ...Object.fromEntries(overlays),
    [MANIFEST]: manifestFor(Object.keys(all)),
    "docs/ideas/0001-proof.md": provenIdea({
      Flag: FLAG,
      Environment: recorded,
    }),
  };
}

const unprovenIn = (errors: string) =>
  [...errors.matchAll(/Flag openbao is on in ([a-z-]+) /g)].map(
    (match) => match[1],
  );

async function progressProof(
  files: Record<string, string>,
): Promise<{ code: number; out: string }> {
  const h = repository(files);
  const code = await run(
    ["flag", "progress", "--environment", "vps", "--json"],
    h.deps,
  );
  return { code, out: h.out() };
}

const proofOf = (proof: string) =>
  new RegExp(`"flag":"openbao",[^}]*"proof":"${proof}"`);

const BROKEN = { [pathOf("broken")]: "{" };

describe("flag audit, flag activate and flag progress count a kore-vps live run for vps", () => {
  it("passes a true vps flag in flag audit", async () => {
    const h = repository(setup({ recorded: "kore-vps", flagged: ["vps"] }));
    expect(await run(["flag", "audit"], h.deps)).toBe(0);
    expect(h.err()).toBe("");
  });

  it("passes a true vps flag with a live run recorded as vps", async () => {
    const h = repository(setup({ recorded: "vps", flagged: ["vps"] }));
    expect(await run(["flag", "audit"], h.deps)).toBe(0);
    expect(h.err()).toBe("");
  });

  it("turns the flag on in vps with flag activate", async () => {
    const h = repository(setup({ recorded: "kore-vps" }));
    expect(await run(activate(FLAG, "vps"), h.deps)).toBe(0);
    expect(h.out()).toBe(
      `Flag ${FLAG} is on in vps; proof: docs/ideas/0001-proof.md\n`,
    );
  });

  it("reports the live run in flag progress", async () => {
    const found = await progressProof(setup({ recorded: "kore-vps" }));
    expect(found.code).toBe(0);
    expect(found.out).toMatch(proofOf("live-run"));
  });

  it("fails a true vps flag in flag audit when its only live run is under another environment", async () => {
    const h = repository(
      setup({ recorded: "k3d-kore-local", flagged: ["vps"] }),
    );
    expect(await run(["flag", "audit"], h.deps)).toBe(1);
    expect(unprovenIn(h.err())).toEqual(["vps"]);
  });

  it.each([
    ["flag activate", activate(FLAG, "vps")],
    ["flag progress", ["flag", "progress", "--environment", "vps"]],
  ])(
    "stops %s when any environment overlay cannot be read",
    async (_command, argv) => {
      const h = repository({
        ...setup({ recorded: "vps" }),
        ...BROKEN,
      });
      expect(await run(argv, h.deps)).toBe(1);
      expect(h.err()).toContain(pathOf("broken"));
    },
  );
});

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
      const h = repository(setup({ recorded, contexts, flagged: refused }));
      expect(await run(["flag", "audit"], h.deps)).toBe(1);
      expect(unprovenIn(h.err())).toEqual(refused);
    });

    it.each(refused)(
      "activate refuses %s and leaves its overlay unchanged",
      async (environment) => {
        const files = setup({ recorded, contexts });
        const h = repository(files);
        expect(await run(activate(FLAG, environment), h.deps)).toBe(1);
        expect(await h.deps.fs.readFile(`/repo/${pathOf(environment)}`)).toBe(
          files[pathOf(environment)],
        );
      },
    );
  },
);
