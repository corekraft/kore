import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readPlan, type TicketFacts } from "./plan-reader.js";
import {
  buildSnapshot,
  isCockpitSnapshot,
  SnapshotRefusal,
  type SnapshotInput,
} from "./snapshot-builder.js";

const OBSERVED = "2026-12-16T09:00:00Z";

const PLAN_TEXT = "# Demo Plan\n\n## Purpose\n\nShow the demo service to its owner. Nothing else.\n\n## Steps\n\n### Step 0: Build\n\n- [x] [feat(demo): build the first slice](https://github.com/corekraft/kore/issues/1001)\n\n### Step 1: Ship\n\n- [ ] [feat(demo): ship the second slice](https://github.com/corekraft/kore/issues/1002)\n";

function fixture(name: string): unknown {
  return JSON.parse(
    readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"),
  );
}

function input(overrides: Partial<SnapshotInput> = {}): SnapshotInput {
  return {
    observedAt: OBSERVED,
    plans: [{ service: "demo", planFile: "demo.md", text: PLAN_TEXT }],
    ...overrides,
  };
}

function planInput(
  text: string,
  extra: Partial<SnapshotInput> = {},
): SnapshotInput {
  return input({
    plans: [{ service: "demo", planFile: "demo.md", text }],
    ...extra,
  });
}

describe("buildSnapshot returns a snapshot that passes the schema", () => {
  it("builds a snapshot that the type guard accepts", () => {
    expect(isCockpitSnapshot(buildSnapshot(input()))).toBe(true);
  });

  it("copies the observed time into both the observedAt and generatedAt fields", () => {
    const snapshot = buildSnapshot(input());
    expect(snapshot.observedAt).toBe(OBSERVED);
    expect(snapshot.generatedAt).toBe(OBSERVED);
  });

  it("refuses a plan whose purpose is over 80 characters, and says the snapshot fails the schema", () => {
    const longPurpose = `${"word ".repeat(16)}x.`;
    const text = PLAN_TEXT.replace(
      "Show the demo service to its owner. Nothing else.",
      longPurpose,
    );
    expect(() => buildSnapshot(planInput(text))).toThrow(
      /does not pass the schema/u,
    );
  });
});

describe("buildSnapshot turns each plan file into a plan block", () => {
  it("gives the plan block of each service its purpose, its source file and its steps", () => {
    const [plan] = buildSnapshot(input()).plans;
    expect(plan).toMatchObject({
      service: "demo",
      purpose: "Show the demo service to its owner.",
      source: { file: "infra/plans/demo.md" },
    });
    expect(plan?.steps.map((step) => step.state)).toEqual(
      readPlan(PLAN_TEXT, new Map()).steps.map((step) => step.state),
    );
  });

  it("lists one service for each plan, with no ideas, features or uptime", () => {
    const snapshot = buildSnapshot(
      input({
        plans: [
          { service: "demo", planFile: "demo.md", text: PLAN_TEXT },
          { service: "other", planFile: "demo.md", text: PLAN_TEXT },
        ],
      }),
    );
    expect(snapshot.services).toEqual([
      { name: "demo", ideas: [], features: [], uptime: {} },
      { name: "other", ideas: [], features: [], uptime: {} },
    ]);
  });

  it("builds no changes, because the change records have no builder yet", () => {
    expect(buildSnapshot(input()).changes).toEqual([]);
  });

  it("refuses a plan with no Purpose section, and names the plan file", () => {
    const text = PLAN_TEXT.replace("## Purpose", "## Aim");
    expect(() => buildSnapshot(planInput(text))).toThrow(
      /infra\/plans\/demo\.md/u,
    );
  });

  it("accepts a blocked step with the blocked-by links unknown cause", () => {
    const url = "https://github.com/corekraft/kore/issues/1001";
    const text = `## Purpose\n\nShow the demo service to its owner.\n\n### Step 0: Wait\n\n- [ ] [Unknown blockers](${url})\n`;
    const tickets: TicketFacts = new Map([
      [url, { state: "open", blockedBy: null }],
    ]);

    const [plan] = buildSnapshot(planInput(text, { tickets })).plans;

    expect(plan?.steps[0]?.state).toBe("blocked");
    expect(plan?.steps[0]?.blockedCause).toBe("blocked-by links unknown");
  });
});

describe("buildSnapshot reads each plan step state from the ticket facts it is given", () => {
  const url = (issue: number) =>
    `https://github.com/corekraft/kore/issues/${issue}`;

  it("prints a closed completed ticket with an open box as done, and a closed not-planned ticket as not done", () => {
    const text = `## Purpose\n\nShow the demo service to its owner.\n\n### Step 0: Build\n\n- [ ] [Build the first slice](${url(1001)})\n\n### Step 1: Ship\n\n- [x] [Ship the second slice](${url(1002)})\n`;
    const tickets: TicketFacts = new Map([
      [url(1001), { state: "completed", blockedBy: [] }],
      [url(1002), { state: "not_planned", blockedBy: [] }],
    ]);

    const [plan] = buildSnapshot(planInput(text, { tickets })).plans;

    expect(plan?.steps.map((step) => step.state)).toEqual(["done", "later"]);
  });
});

describe("buildSnapshot puts the plan block into the snapshot before the idea rows", () => {
  it("refuses a plan whose text holds a token, and names the field that holds it", () => {
    const text = PLAN_TEXT.replace(
      "Show the demo service to its owner.",
      "Show the demo service with ghp_example1234 to its owner.",
    );
    expect(() => buildSnapshot(planInput(text))).toThrow(
      /\$\.plans\[0\]\.purpose/u,
    );
  });

  it("lists the plans before the services, so the plan block comes before the idea rows", () => {
    expect(Object.keys(buildSnapshot(input()))).toEqual([
      "schemaVersion",
      "observedAt",
      "generatedAt",
      "plans",
      "services",
      "changes",
    ]);
  });

  it("never returns an empty plans list when a plan file has steps", () => {
    expect(buildSnapshot(input()).plans).toHaveLength(1);
    expect(buildSnapshot(input()).plans[0]?.steps.length).toBeGreaterThan(0);
  });
});

describe("buildSnapshot gives each plan step its alias", () => {
  it("gives a step with a ticket the ticket number as its alias, whether the step is done or open", () => {
    const [plan] = buildSnapshot(input()).plans;
    expect(plan?.steps.map((step) => step.alias)).toEqual(["1001", "1002"]);
  });

  it("gives a step with no ticket its title as its alias", () => {
    const text = `${PLAN_TEXT}\n### Prove it\n\n- [ ] Write the proof\n`;
    const [plan] = buildSnapshot(planInput(text)).plans;
    expect(plan?.steps.at(-1)?.alias).toBe("Prove it");
  });

  it("refuses a step whose alias holds a token, and names the alias field", () => {
    const text = `${PLAN_TEXT}\n### Prove it with ghp_example1234\n\n- [ ] Write the proof\n`;
    expect(() => buildSnapshot(planInput(text))).toThrow(
      /\$\.plans\[0\]\.steps\[2\]\.alias/u,
    );
  });
});

describe("isCockpitSnapshot checks a value against the snapshot contract", () => {
  it("accepts the plan-undercurrent fixture", () => {
    expect(isCockpitSnapshot(fixture("plan-undercurrent"))).toBe(true);
  });

  it("refuses the refused-unknown-field fixture", () => {
    expect(isCockpitSnapshot(fixture("refused-unknown-field"))).toBe(false);
  });

  it("refuses a value that is not an object", () => {
    expect(isCockpitSnapshot("all well")).toBe(false);
    expect(isCockpitSnapshot(null)).toBe(false);
  });
});

const OTHER = "https://github.com/invented/tool/issues/";

function built(plan: string) {
  const said: string[] = [];
  const snapshot = buildSnapshot(
    planInput(plan, { onLeftOut: (line) => said.push(line) }),
  );
  return { steps: snapshot.plans[0]!.steps, said };
}

describe("buildSnapshot and a ticket link of another github.com owner", () => {
  const text = PLAN_TEXT.replaceAll(
    "https://github.com/corekraft/kore/issues/",
    OTHER,
  );

  it("keeps the row and its text without the link, and says so", () => {
    const own = built(PLAN_TEXT).steps;

    const { steps, said } = built(text);

    expect(own[0]!.proofLink).not.toBeNull();

    expect(steps).toEqual(
      own.map((step) => ({ ...step, link: null, proofLink: null })),
    );
    expect(said).toEqual(
      [
        ["proofLink", own[0]!.title],
        ["link", own[1]!.title],
      ].map(
        ([field, title]) =>
          `The snapshot leaves out a link that is not an allowed link of https://github.com/corekraft/kore/, the ${field} of the step "${title}" in infra/plans/demo.md. The row shows its text without it. Link an issue or a pull request of corekraft/kore to show a link.\n`,
      ),
    );
  });

  it("leaves out a link of another repository of corekraft and keeps the post", () => {
    const plan = PLAN_TEXT.replace(
      "https://github.com/corekraft/kore/issues/1002",
      "https://github.com/corekraft/invented/issues/1002",
    );

    const { steps, said } = built(plan);

    expect(steps[1]!.link).toBeNull();
    expect(said).toHaveLength(1);
  });

  it("writes no owner or repository name of a left-out link into the notice or the snapshot", () => {
    const token = ["gh", "o_", "0".repeat(16)].join("");
    const plan = text.replace(
      `${OTHER}1002`,
      `https://github.com/invented/${token}/issues/1002`,
    );
    const { steps, said } = built(plan);
    const written = [said.join(""), JSON.stringify(steps)].join("");

    expect(written).not.toContain(token);
    expect(written).not.toContain("invented");
    expect(steps[1]!.link).toBeNull();
  });

  it("leaves a link with a token of a known form in place, and the refusal holds its field and not the token", () => {
    const token = ["gh", "p_", "0".repeat(16)].join("");
    const plan = text.replace(
      `${OTHER}1002`,
      `https://github.com/invented/${token}/issues/1002`,
    );
    let refused: unknown;
    let said: string[] = [];

    try {
      said = built(plan).said;
    } catch (error) {
      refused = error;
    }

    expect(refused).toMatchObject({
      secretPaths: ["$.plans[0].steps[1].link"],
    });
    expect(String(refused)).not.toContain(token);
    expect(said.join("")).not.toContain(token);
  });

  it("keeps a link of corekraft and says nothing", () => {
    const { steps, said } = built(PLAN_TEXT);

    expect(steps[1]!.link).toBe(
      "https://github.com/corekraft/kore/issues/1002",
    );
    expect(said).toEqual([]);
  });
});

describe("buildSnapshot and a pull link of corekraft/kore that is not an allowed link", () => {
  it("says that the link is not an allowed link, and names no link", () => {
    const text = PLAN_TEXT.replace(
      "https://github.com/corekraft/kore/issues/1002",
      "https://github.com/corekraft/kore/wiki/pull/3",
    );

    const { steps, said } = built(text);

    expect(steps[1]!.link).toBeNull();
    expect(said).toEqual([
      'The snapshot leaves out a link that is not an allowed link of https://github.com/corekraft/kore/, the link of the step "Ship" in infra/plans/demo.md. The row shows its text without it. Link an issue or a pull request of corekraft/kore to show a link.\n',
    ]);
    expect(said.join("")).not.toContain("wiki");
  });
});

describe("buildSnapshot builds the products from PRODUCT.md texts", () => {
  const undercurrent = "---\ndomains: [undercurrent, kore-api, factory]\nlane: undercurrent-lead\n---\n\n# Undercurrent: the factory view\n\nThe factory view.\n";
  const flagger = "---\ndomains: [app-flags]\nlane: feature-flags-lead\n---\n\n# Flagger\n\nThe flags.\n";
  function refusalOf(overrides: Partial<SnapshotInput>): SnapshotRefusal {
    try {
      buildSnapshot(input(overrides));
    } catch (error) {
      if (error instanceof SnapshotRefusal) { return error; }
      throw error;
    }
    throw new Error("The build did not refuse.");
  }
  it("puts each valid file into products in order, with lane null, and the snapshot passes the schema", () => {
    const snapshot = buildSnapshot(
      input({
        productFiles: [
          { folder: "undercurrent", text: undercurrent },
          { folder: "flagger", text: flagger },
        ],
        knownDomains: ["app-flags", "factory", "kore-api", "undercurrent"],
      }),
    );
    expect(snapshot.products).toEqual([
      { slug: "undercurrent", name: "Undercurrent: the factory view", domains: ["undercurrent", "kore-api", "factory"], lane: null },
      { slug: "flagger", name: "Flagger", domains: ["app-flags"], lane: null },
    ]);
    expect(isCockpitSnapshot(snapshot)).toBe(true);
  });
  it("refuses a product whose name holds a path, and names the product field", () => {
    const refusal = refusalOf({
      productFiles: [{ folder: "demo", text: "---\ndomains: [demo]\nlane: demo-lead\n---\n\n# /home/agent\n" }],
      knownDomains: ["demo"],
    });
    expect(refusal.message).toBe("Secret-like values found at: $.products[0].name");
    expect(refusal.secretPaths).toEqual(["$.products[0].name"]);
  });
  it("refuses a file with no front matter, and keeps the reader's message", () => {
    const refusal = refusalOf({ productFiles: [{ folder: "demo", text: "# Demo\n" }] });
    expect(refusal.schemaProblems).toEqual([
      "docs/products/demo/PRODUCT.md has no front matter. Add a block between two --- lines with the keys domains and lane.",
    ]);
  });
});
