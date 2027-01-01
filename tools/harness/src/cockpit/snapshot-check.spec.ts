import { describe, expect, it } from "vitest";
import { checkSnapshot, unsupportedKeywords } from "./snapshot-check.js";

const SNAPSHOT = {
  schemaVersion: 1,
  observedAt: "2026-12-16T09:00:00Z",
  generatedAt: "2026-12-16T09:00:00Z",
  services: [{ name: "demo", ideas: [], features: [], uptime: {} }],
  plans: [
    {
      service: "demo",
      purpose: "Show the demo cockpit.",
      source: { file: "infra/plans/demo.md", version: "0123456789ab" },
      steps: [
        {
          alias: "step-0",
          title: "Add the probe",
          state: "done",
          blockedCause: null,
          replaces: null,
          subjectKey: "demo:planstep:step-0",
          lastChange: null,
          link: null,
          proofLink: null,
        },
      ],
    },
  ],
  changes: [],
};

type Doc = Record<string, unknown>;

function snapshotWith(edit: (snapshot: Doc) => void): string {
  const snapshot = structuredClone(SNAPSHOT) as Doc;
  edit(snapshot);
  return JSON.stringify(snapshot);
}

function first(list: unknown): Doc {
  return (list as Doc[])[0]!;
}

function stepOf(snapshot: Doc): Doc {
  return first(first(snapshot["plans"])["steps"]);
}

function uptimeWith(strip: unknown[]): Doc {
  return {
    "kore-prod": {
      state: "up",
      lastRecord: null,
      strip,
      worstDay: null,
      deploys: null,
      asOf: "2026-12-16T09:00:00Z",
    },
  };
}

const DAY = { date: "2026-12-01", upMinutes: 1440, downMinutes: 0 };

describe("checkSnapshot accepts a snapshot that the contract allows", () => {
  it("accepts a snapshot with one planned service and one done step", () => {
    expect(checkSnapshot(JSON.stringify(SNAPSHOT))).toEqual([]);
  });

  it("accepts a strip day with no canary records, which has null up and down minutes", () => {
    const text = snapshotWith((snapshot) => {
      first(snapshot["services"])["uptime"] = uptimeWith([
        { date: "2026-12-01", upMinutes: null, downMinutes: null },
      ]);
    });

    expect(checkSnapshot(text)).toEqual([]);
  });
});

describe("checkSnapshot refuses what the contract forbids and names the field", () => {
  it("refuses a step title over 80 characters and names its path", () => {
    const text = snapshotWith((snapshot) => {
      stepOf(snapshot)["title"] = "x".repeat(81);
    });

    expect(checkSnapshot(text)).toEqual([
      "$.plans[0].steps[0].title is 81 characters, over the 80-character limit. Shorten it.",
    ]);
  });

  it("refuses a step state outside the five words and lists them", () => {
    const text = snapshotWith((snapshot) => {
      stepOf(snapshot)["state"] = "bogus";
    });

    expect(checkSnapshot(text)).toEqual([
      '$.plans[0].steps[0].state is "bogus", which is not one of "done", "now", "blocked", "next", "later".',
    ]);
  });

  it("refuses an unknown field in a step and gives its place, not its name", () => {
    const text = snapshotWith((snapshot) => {
      Object.assign(stepOf(snapshot), { colour: "red" });
    });

    expect(checkSnapshot(text)).toEqual([
      "$.plans[0].steps[0] has an unknown field. Remove each field that the layout does not name; the layout is in tools/harness/src/cockpit/snapshot.schema.json.",
    ]);
  });

  it("refuses a document over 64 KiB before it parses the document", () => {
    expect(checkSnapshot(" ".repeat(65537))).toEqual([
      "The document is 65537 bytes, over the 65536-byte cap (64 KiB). Remove what the layout does not need.",
    ]);
  });

  it("reads every keyword the contract uses, so no rule goes unchecked", () => {
    expect(unsupportedKeywords()).toEqual([]);
  });
});

describe("checkSnapshot applies the core rules of the contract", () => {
  it("required: refuses a snapshot with no observedAt and names the field", () => {
    const text = snapshotWith((snapshot) => {
      delete snapshot["observedAt"];
    });

    expect(checkSnapshot(text)).toEqual([
      "observedAt is required, but $ has no observedAt. Add it.",
    ]);
  });

  it("type: refuses a schemaVersion that is a string, not an integer", () => {
    const text = snapshotWith((snapshot) => {
      snapshot["schemaVersion"] = "1";
    });

    expect(checkSnapshot(text)).toEqual([
      '$.schemaVersion should be integer, but it is "1".',
    ]);
  });

  it("pattern: refuses a step link that is not a GitHub issue or pull URL", () => {
    const text = snapshotWith((snapshot) => {
      stepOf(snapshot)["link"] = "https://github.com/corekraft/kore/pulls/5";
    });

    expect(checkSnapshot(text)).toEqual([
      String.raw`$.plans[0].steps[0].link does not match ^https://github\.com/[^\s]+/(issues|pull)/[0-9]+$.`,
    ]);
  });

  it("format date-time: refuses a generatedAt that is not a real calendar time", () => {
    const text = snapshotWith((snapshot) => {
      snapshot["generatedAt"] = "2026-02-30T09:00:00Z";
    });

    expect(checkSnapshot(text)).toEqual([
      "$.generatedAt is not a date-time string.",
    ]);
  });

  it("format date: refuses a strip day that is not a real calendar date", () => {
    const text = snapshotWith((snapshot) => {
      first(snapshot["services"])["uptime"] = uptimeWith([
        { ...DAY, date: "2026-02-30" },
      ]);
    });

    expect(checkSnapshot(text)).toEqual([
      "$.services[0].uptime.kore-prod.strip[0].date is not a date string.",
    ]);
  });
});

describe("checkSnapshot applies the uptime and reference rules of the contract", () => {
  it("maximum: refuses a strip day with more than 1440 up minutes", () => {
    const text = snapshotWith((snapshot) => {
      first(snapshot["services"])["uptime"] = uptimeWith([
        { ...DAY, upMinutes: 1441 },
      ]);
    });

    expect(checkSnapshot(text)).toEqual([
      "$.services[0].uptime.kore-prod.strip[0].upMinutes is 1441, over the maximum 1440.",
    ]);
  });

  it("minimum: refuses a strip day with negative down minutes", () => {
    const text = snapshotWith((snapshot) => {
      first(snapshot["services"])["uptime"] = uptimeWith([
        { ...DAY, downMinutes: -1 },
      ]);
    });

    expect(checkSnapshot(text)).toEqual([
      "$.services[0].uptime.kore-prod.strip[0].downMinutes is -1, under the minimum 0.",
    ]);
  });

  it("maxItems: refuses a strip of 15 days, over the 14-day cap", () => {
    const text = snapshotWith((snapshot) => {
      first(snapshot["services"])["uptime"] = uptimeWith(Array(15).fill(DAY));
    });

    expect(checkSnapshot(text)).toEqual([
      "$.services[0].uptime.kore-prod.strip has 15 items, over the 14-item limit.",
    ]);
  });

  it("propertyNames: refuses an environment name that is not lower-case with dashes", () => {
    const text = snapshotWith((snapshot) => {
      first(snapshot["services"])["uptime"] = {
        "Kore Prod": uptimeWith([DAY])["kore-prod"],
      };
    });

    expect(checkSnapshot(text)).toEqual([
      "$.services[0].uptime.<key 1> does not match ^(?![a-z0-9-]*[0-9a-f]{20})[a-z][a-z0-9-]{0,39}$.",
    ]);
  });

  it("$ref: resolves a cell to its definition and refuses a cell word outside its list", () => {
    const text = snapshotWith((snapshot) => {
      first(snapshot["services"])["features"] = [
        {
          name: "demo-flag",
          group: null,
          cells: {
            "kore-prod": { cell: "bogus", since: null, reason: null },
          },
          asOf: "2026-12-16T09:00:00Z",
          subjectKey: "demo:flag:1",
          lastChange: null,
          aliases: [],
        },
      ];
    });

    expect(checkSnapshot(text)).toEqual([
      '$.services[0].features[0].cells.kore-prod.cell is "bogus", which is not one of "blank", "off", "ready", "active", "not-proven".',
    ]);
  });
});

describe("checkSnapshot applies the products and the service domain of the contract", () => {
  it("accepts the products of a snapshot and the domain of a service", () => {
    const text = snapshotWith((snapshot) => {
      first(snapshot["services"])["domain"] = "demo";
      snapshot["products"] = [
        { slug: "demo", name: "Demo product", domains: ["demo"], lane: null },
        {
          slug: "other",
          name: "Other",
          domains: ["demo"],
          lane: {
            working: 4,
            blocked: 1,
            spendTodayUsd: 12.4,
            asOf: "2026-12-16T08:55:00Z",
          },
        },
      ];
    });

    expect(checkSnapshot(text)).toEqual([]);
  });

  it("refuses a product name that holds a path and names its path", () => {
    const text = snapshotWith((snapshot) => {
      snapshot["products"] = [
        { slug: "demo", name: "/home/agent", domains: ["demo"], lane: null },
      ];
    });

    expect(checkSnapshot(text)).toEqual([
      "$.products[0].name does not match ^[^/]+$.",
    ]);
  });

  it("refuses a service domain that is not a slug and names its path", () => {
    const text = snapshotWith((snapshot) => {
      first(snapshot["services"])["domain"] = "Not A Slug";
    });

    expect(checkSnapshot(text)).toEqual([
      "$.services[0].domain does not match ^(?![a-z0-9-]*[0-9a-f]{20})[a-z][a-z0-9-]{0,39}$.",
    ]);
  });

  it("refuses a negative spend in a product lane and names its path", () => {
    const text = snapshotWith((snapshot) => {
      snapshot["products"] = [
        {
          slug: "demo",
          name: "Demo product",
          domains: ["demo"],
          lane: {
            working: 4,
            blocked: 1,
            spendTodayUsd: -1,
            asOf: "2026-12-16T08:55:00Z",
          },
        },
      ];
    });

    expect(checkSnapshot(text)).toEqual([
      "$.products[0].lane.spendTodayUsd is -1, under the minimum 0.",
    ]);
  });
});

const PRODUCT = [
  '{"slug":"flagger","name":"Flagger","domains":["factory","kore-api"],"lane":',
  '{"working":3,"blocked":1,"spendTodayUsd":6,"asOf":"2026-12-16T08:55:00Z",',
  '"domains":[{"domain":"factory","spendTodayUsd":5,"capabilities":[{"id":"factory/x",',
  '"spendTodayUsd":5,"agents":[{"name":"a1","state":"working"},',
  '{"name":"a2","state":"blocked"}]}]},{"domain":"kore-api","spendTodayUsd":null,',
  '"capabilities":[{"id":"kore-api/y","spendTodayUsd":null,',
  '"agents":[{"name":"a3","state":"working"}]}]}],',
  '"unassigned":{"spendTodayUsd":1,"agents":[{"name":"a4","state":"working"}]}}}',
].join("");

function withProduct(product: string): string {
  return snapshotWith((snapshot) => {
    snapshot["products"] = [JSON.parse(product)];
  });
}

describe("checkSnapshot applies the capabilities of each product lane", () => {
  it("accepts a lane with domains, capabilities, agents and an unassigned group", () => {
    expect(checkSnapshot(withProduct(PRODUCT))).toEqual([]);
  });

  it("accepts a lane that has no domains and no unassigned group", () => {
    const product = JSON.parse(PRODUCT) as { lane: Doc };
    delete product.lane["domains"];
    delete product.lane["unassigned"];

    expect(checkSnapshot(withProduct(JSON.stringify(product)))).toEqual([]);
  });

  it("refuses an agent name that holds a private path and names its path", () => {
    expect(
      checkSnapshot(withProduct(PRODUCT.replace('"a1"', '"/home/agent/x"'))),
    ).toEqual([
      "$.products[0].lane.domains[0].capabilities[0].agents[0].name does not match ^(?![A-Za-z0-9._-]*(ghp_|github_pat_|[0-9a-f]{20}))[A-Za-z0-9][A-Za-z0-9._-]*$.",
    ]);
  });
});
