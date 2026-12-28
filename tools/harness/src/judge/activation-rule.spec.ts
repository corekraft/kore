import { describe, expect, it } from "vitest";
import type { ChangedFile } from "./diff.js";
import { activationRule, type OverlayPair } from "./activation-rule.js";

type Obj = Record<string, unknown>;

const file = (path: string, extra: Partial<ChangedFile> = {}): ChangedFile =>
  ({
    path,
    previousPath: path,
    status: "modified",
    deleted: false,
    added: [],
    addedLines: [],
    removed: 0,
    netRemoved: 0,
    after: [],
    trail: [],
    ...extra,
  }) as ChangedFile;

const VPS = "infra/environments/vps/environment.yaml";
const LOCAL = "infra/environments/local/environment.yaml";

const overlay = (
  environment: string,
  features: Record<string, boolean>,
  rest: Obj = {},
): Obj => ({ features, ...rest });

const pair = (
  environment: string,
  before: Obj | undefined,
  after: Obj | undefined,
): OverlayPair => ({
  environment,
  path: `infra/environments/${environment}/environment.yaml`,
  before,
  after,
});

const IDEA = "docs/ideas/0187-judge-activation-works-in-vps.md";

describe("activationRule passes one flag turned on outside local", () => {
  it("passes a single false-to-true flip in vps with no other changed value", () => {
    const result = activationRule(
      [file(VPS)],
      [
        pair(
          "vps",
          overlay("vps", { "in-cluster-ca": false }, { production: true }),
          overlay("vps", { "in-cluster-ca": true }, { production: true }),
        ),
      ],
    );
    expect(result.refusals).toEqual([]);
    expect(result.flips).toEqual([
      { flag: "in-cluster-ca", environment: "vps", production: true },
    ]);
  });

  it("passes a PR with an idea record and a spec file beside the flip", () => {
    const result = activationRule(
      [
        file(VPS),
        file(IDEA, { status: "added" }),
        file("tools/harness/src/judge/activation.spec.ts", {
          status: "added",
        }),
      ],
      [pair("vps", overlay("vps", { a: false }), overlay("vps", { a: true }))],
    );
    expect(result.refusals).toEqual([]);
    expect(result.flips).toHaveLength(1);
  });
});

describe("activationRule refuses what an activation may not carry", () => {
  it("refuses a flag turned on in local, since an activation turns a flag on outside local", () => {
    const result = activationRule(
      [file(LOCAL)],
      [
        pair(
          "local",
          overlay("local", { a: false }),
          overlay("local", { a: true }),
        ),
      ],
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain("local");
  });

  it("refuses a second changed overlay value beside the flip", () => {
    const result = activationRule(
      [file(VPS)],
      [
        pair(
          "vps",
          overlay("vps", { a: false }, { images: { api: "1" } }),
          overlay("vps", { a: true }, { images: { api: "2" } }),
        ),
      ],
    );
    expect(result.refusals.join(" ")).toContain("images");
  });

  it("refuses a true-to-false change, which is not a turn-on", () => {
    const result = activationRule(
      [file(VPS)],
      [
        pair(
          "vps",
          overlay("vps", { a: true, b: false }),
          overlay("vps", { a: false, b: true }),
        ),
      ],
    );
    expect(result.refusals.join(" ")).toContain("a");
  });

  it("refuses a flag the head adds that the base does not declare", () => {
    const result = activationRule(
      [file(VPS)],
      [pair("vps", overlay("vps", {}), overlay("vps", { a: true }))],
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain("a");
  });
});

describe("activationRule refuses a source file or a deleted file", () => {
  it("refuses an added source file", () => {
    const result = activationRule(
      [
        file(VPS),
        file("tools/harness/src/judge/new-gate.ts", { status: "added" }),
      ],
      [pair("vps", overlay("vps", { a: false }), overlay("vps", { a: true }))],
    );
    expect(result.refusals.join(" ")).toContain(
      "tools/harness/src/judge/new-gate.ts",
    );
  });

  it("refuses a changed source file, not only an added one", () => {
    const result = activationRule(
      [file(VPS), file("tools/harness/src/judge/hints.ts")],
      [pair("vps", overlay("vps", { a: false }), overlay("vps", { a: true }))],
    );
    expect(result.refusals.join(" ")).toContain(
      "tools/harness/src/judge/hints.ts",
    );
  });

  it("refuses a deleted file", () => {
    const result = activationRule(
      [file(VPS), file(IDEA, { deleted: true })],
      [pair("vps", overlay("vps", { a: false }), overlay("vps", { a: true }))],
    );
    expect(result.refusals.join(" ")).toContain(IDEA);
  });
});

describe("activationRule refuses an unreadable or unchanged overlay", () => {
  it("refuses an overlay that is unreadable at the base", () => {
    const result = activationRule(
      [file(VPS)],
      [pair("vps", undefined, overlay("vps", { a: true }))],
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain("vps");
  });

  it("refuses an overlay that is unreadable at the head", () => {
    const result = activationRule(
      [file(VPS)],
      [pair("vps", overlay("vps", { a: false }), undefined)],
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain("vps");
  });

  it("refuses a change that turns no flag on", () => {
    const result = activationRule(
      [file(VPS)],
      [pair("vps", overlay("vps", { a: false }), overlay("vps", { a: false }))],
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain("turns no flag on");
  });

  it("refuses a PR that touches no overlay at all", () => {
    const result = activationRule([file(IDEA)], []);
    expect(result.refusals.join(" ")).toContain("turns no flag on");
  });
});

const RECORDS = "infra/activations.yaml";
const ENTRY = {
  flag: "in-cluster-ca",
  environment: "vps",
  activatedAt: "2026-12-23T10:00:00.000Z",
  proof: "0100",
};

describe("activationRule accepts the activations file as its one added entry", () => {
  const records = {
    path: RECORDS,
    before: { activations: [] },
    after: { activations: [ENTRY] },
  };

  it("passes a flip beside one added entry that matches it, and returns the entry", () => {
    const result = activationRule(
      [file(VPS), file(RECORDS)],
      [
        pair(
          "vps",
          { features: { "in-cluster-ca": false }, production: true },
          { features: { "in-cluster-ca": true }, production: true },
        ),
      ],
      records,
    );
    expect(result.refusals).toEqual([]);
    expect(result.entries).toEqual([ENTRY]);
  });

  it("refuses the activations file when it is deleted", () => {
    const result = activationRule(
      [file(VPS), file(RECORDS, { deleted: true })],
      [
        pair(
          "vps",
          { features: { "in-cluster-ca": false } },
          { features: { "in-cluster-ca": true } },
        ),
      ],
      records,
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain(`${RECORDS} is deleted`);
  });

  it("refuses the activations file when no pair of its entries was read", () => {
    const result = activationRule(
      [file(VPS), file(RECORDS)],
      [
        pair(
          "vps",
          { features: { "in-cluster-ca": false } },
          { features: { "in-cluster-ca": true } },
        ),
      ],
      undefined,
    );
    expect(result.refusals.join(" ")).toContain(`${RECORDS} cannot be read`);
  });
});

describe("activationRule holds one turn-on in a production activation", () => {
  const PROD_VPS = pair(
    "vps",
    { features: { "in-cluster-ca": false }, production: true },
    { features: { "in-cluster-ca": true }, production: true },
  );
  const NONPROD_TWO = pair(
    "nonprod",
    { features: { "in-cluster-ca": false, gateway: false }, production: false },
    { features: { "in-cluster-ca": true, gateway: true }, production: false },
  );

  it("refuses a production turn-on that comes with a second turn-on in the same pull request", () => {
    const result = activationRule(
      [file(VPS), file("infra/environments/nonprod/environment.yaml")],
      [PROD_VPS, NONPROD_TWO],
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain(
      "a production activation holds one turn-on; this PR turns on 3",
    );
  });

  it("passes two turn-ons in nonproduction, as before", () => {
    const result = activationRule(
      [file("infra/environments/nonprod/environment.yaml")],
      [NONPROD_TWO],
    );
    expect(result.refusals).toEqual([]);
    expect(result.flips).toHaveLength(2);
  });
});
