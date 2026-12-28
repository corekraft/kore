import { describe, expect, it, vi } from "vitest";
import type { FileSystem, Runner } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { cockpitCommands } from "./cockpit-commands.js";

const PLAN_PATH = "/repo/infra/plans/24-undercurrent-cockpit.md";
const CATALOG_PATH = "/repo/tools/kore/src/config/service-plans.txt";
const COMMIT = "d4e9e2cc963b32d33fd5a18371e0fe2bdaaa3039";
const COMPONENTS = "infra/catalog/components.yaml";
const ENVIRONMENT = "infra/environments/nonprod/environment.yaml";
const NOW = "2026-01-02T03:04:05.000Z";
const PLAN = [
  "## Purpose",
  "",
  "Show the cockpit of Undercurrent.",
  "",
  "### Step 0: Add the probe",
  "",
  "- [x] [Shipped](https://github.com/corekraft/kore/issues/5001)",
  "",
].join("\n");
const PLATFORM_RECORDS = {
  [COMPONENTS]: JSON.stringify({
    components: [
      { name: "undercurrent", readiness: ["deployment/undercurrent"] },
      { name: "oci-registry", readiness: ["deployment/oci-registry"] },
      {
        name: "metrics-server",
        featureFlag: "autoscaling-defaults",
        readiness: ["deployment/metrics-server"],
      },
    ],
  }),
  [ENVIRONMENT]: JSON.stringify({
    features: { "autoscaling-defaults": false },
  }),
};
const CHECKOUT_COMPONENTS = "/repo/infra/catalog/components.yaml";
const CHECKOUT_NAMES = JSON.stringify({
  components: [{ name: "oci-registry", displayName: "Container registry" }],
});
const COMMIT_LINE =
  "Platform as declared at commit d4e9e2cc, read 01-02 03:04Z";
const UNKNOWN_UPTIME = {
  state: "unknown",
  lastRecord: null,
  strip: [],
  worstDay: null,
  deploys: null,
  asOf: NOW,
};
const OFF_FEATURE = {
  name: "autoscaling-defaults",
  group: null,
  cells: { "kore-nonprod": { cell: "off", since: null, reason: null } },
  asOf: NOW,
  subjectKey: "metrics-server:flag:autoscaling-defaults",
  lastChange: null,
  aliases: [],
};
const NOT_A_COMMIT =
  "The platform services are left out, because --platform-commit does not hold a full 40 character commit of lowercase hex. Pass the full commit that kore-nonprod runs, then run the command again. The other services are not affected.\n";
const POST_ENV = {
  COCKPIT_PUBLISH: "1",
  COCKPIT_TARGET: "nonprod",
  ACTIONS_ID_TOKEN_REQUEST_URL: "https://token.example.test/oidc?run=7",
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: ["runner", "request", "value"].join("-"),
};

function gitAt(records: Record<string, string>): Runner {
  const run = vi.fn(async (_command: string, args: readonly string[]) => {
    const path = (args[1] ?? "").split(":").slice(1).join(":");
    if (path in records) {
      return { stdout: records[path]!, stderr: "", code: 0 };
    }
    return { stdout: "", stderr: "fatal: no such path", code: 128 };
  });
  return { run } as unknown as Runner;
}

function publishWith(
  options: Record<string, string | boolean>,
  records: Record<string, string> = PLATFORM_RECORDS,
) {
  const found = fakeContext({ options });
  found.deps.fs = {
    readFile: vi.fn(async (path: string) => {
      if (path === CATALOG_PATH) {
        return "undercurrent 24-undercurrent-cockpit.md\n";
      }
      if (path === PLAN_PATH) {
        return PLAN;
      }
      if (path === CHECKOUT_COMPONENTS) {
        return CHECKOUT_NAMES;
      }
      throw Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
    }),
    readdir: vi.fn(async () => ["undercurrent.yaml"]),
  } as unknown as FileSystem;
  found.deps.runner = gitAt(records);
  return found;
}

describe("harness cockpit publish --dry-run --platform-commit lists the platform services of that commit", () => {
  it("lists each platform service once, with its state unknown, and its off flag as one feature", async () => {
    const found = publishWith({
      "dry-run": true,
      "platform-commit": COMMIT,
    });

    const code = await cockpitCommands["publish"]!.run(found.context);

    const snapshot = JSON.parse(found.out());
    expect({ code, err: found.err(), services: snapshot.services }).toEqual({
      code: 0,
      err: "",
      services: [
        { name: "undercurrent", ideas: [], features: [], uptime: {} },
        { name: COMMIT_LINE, ideas: [], features: [], uptime: {} },
        {
          name: "Container registry · oci-registry",
          ideas: [],
          features: [],
          uptime: { "kore-nonprod": UNKNOWN_UPTIME },
        },
        {
          name: "metrics-server",
          ideas: [],
          features: [OFF_FEATURE],
          uptime: { "kore-nonprod": UNKNOWN_UPTIME },
        },
      ],
    });
  });

  it("prints the other services and a notice that names the fetch when the commit cannot be read", async () => {
    const found = publishWith(
      { "dry-run": true, "platform-commit": COMMIT },
      {},
    );

    const code = await cockpitCommands["publish"]!.run(found.context);

    const snapshot = JSON.parse(found.out());
    expect({
      code,
      err: found.err(),
      services: snapshot.services.map(
        (service: { name: string }) => service.name,
      ),
    }).toEqual({
      code: 0,
      err: `The platform services are left out, because the records of commit ${COMMIT} cannot be read: git could not read ${COMPONENTS} at that commit: fatal: no such path. Fetch the commit with git fetch --depth=1 origin ${COMMIT}, then run the command again. The other services are not affected.\n`,
      services: ["undercurrent"],
    });
  });

  it("prints a notice that the value is not a commit, and the other services", async () => {
    const found = publishWith({ "dry-run": true, "platform-commit": "main" });

    const code = await cockpitCommands["publish"]!.run(found.context);

    const snapshot = JSON.parse(found.out());
    expect({
      code,
      err: found.err(),
      services: snapshot.services.map(
        (service: { name: string }) => service.name,
      ),
    }).toEqual({
      code: 0,
      err: NOT_A_COMMIT,
      services: ["undercurrent"],
    });
  });
});

describe("harness cockpit publish posts the platform services in the body of the snapshot", () => {
  it("posts each platform service with its state unknown and its off flag", async () => {
    const fetch = vi.fn(async (input: string | URL) => {
      if (String(input).includes("token.example.test")) {
        return new Response(
          JSON.stringify({ value: ["oidc", "value"].join("-") }),
          {
            status: 200,
          },
        );
      }
      return new Response("", { status: 202 });
    });
    vi.stubGlobal("fetch", fetch);
    const found = publishWith({ "platform-commit": COMMIT });
    found.deps.env = POST_ENV;

    const code = await cockpitCommands["publish"]!.run(found.context);

    const calls = fetch.mock.calls as unknown as Array<
      [string | URL, RequestInit?]
    >;
    const ingest = calls.find(([input]) =>
      String(input).includes("cockpit/snapshots"),
    );
    const body = JSON.parse(ingest?.[1]?.body as string);
    expect({
      code,
      services: body.services.map((service: { name: string }) => service.name),
      metricsServerFeatures: body.services[3].features,
    }).toEqual({
      code: 0,
      services: [
        "undercurrent",
        COMMIT_LINE,
        "Container registry · oci-registry",
        "metrics-server",
      ],
      metricsServerFeatures: [OFF_FEATURE],
    });
    vi.unstubAllGlobals();
  });
});

describe("harness cockpit publish counts the services it posts without the commit line", () => {
  it("says it posted the plan service and each platform service, and not the commit line", async () => {
    const fetch = vi.fn(async (input: string | URL) => {
      if (String(input).includes("token.example.test")) {
        return new Response(
          JSON.stringify({ value: ["oidc", "value"].join("-") }),
          { status: 200 },
        );
      }
      return new Response("", { status: 202 });
    });
    vi.stubGlobal("fetch", fetch);
    const found = publishWith({ "platform-commit": COMMIT });
    found.deps.env = POST_ENV;

    const code = await cockpitCommands["publish"]!.run(found.context);
    vi.unstubAllGlobals();

    expect({ code, out: found.out() }).toEqual({
      code: 0,
      out: "Posted the snapshot of 3 services to Undercurrent (status 202).\n",
    });
  });
});
