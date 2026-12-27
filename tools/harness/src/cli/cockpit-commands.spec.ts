import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { cockpitCommands } from "./cockpit-commands.js";

const PLAN_PATH = "/repo/infra/plans/24-undercurrent-cockpit.md";
const CATALOG_PATH = "/repo/tools/kore/src/config/service-plans.txt";

const PLAN = [
  "## Purpose",
  "",
  "Show the cockpit of Undercurrent.",
  "",
  "### Step 0: Add the probe",
  "",
  "- [x] [Shipped](https://github.com/corekraft/kore/issues/5001)",
  "",
  "### Step 1: Run the probe",
  "",
  "- [ ] [Open](https://github.com/corekraft/kore/issues/5002)",
  "",
].join("\n");

function fakeFs(files: Record<string, string>, dirs: Record<string, string[]>) {
  const reads: string[] = [];
  const fs = {
    readFile: vi.fn(async (path: string) => {
      reads.push(path);
      if (path in files) {
        return files[path]!;
      }
      throw Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
    }),
    readdir: vi.fn(async (path: string) => {
      reads.push(path);
      return dirs[path] ?? [];
    }),
  } as unknown as FileSystem;
  return { fs, reads };
}

const REGISTERED = {
  "/repo/infra/services": ["undercurrent.yaml", "delivery-probe.yaml"],
};

function publishWith(
  files: Record<string, string>,
  options: Record<string, string | boolean> = { "dry-run": true },
) {
  const found = fakeContext({ options });
  const { fs, reads } = fakeFs(files, REGISTERED);
  found.deps.fs = fs;
  const env = new Proxy({} as Record<string, string | undefined>, {
    get(_target, key) {
      touchedEnv.push(String(key));
      return undefined;
    },
  });
  found.deps.env = env;
  return { found, reads };
}

const touchedEnv: string[] = [];

describe("harness cockpit publish --dry-run prints the plans first, with each step by its ticket number", () => {
  it("prints the keys in the builder's order, and each step's alias as its ticket number", async () => {
    const { found } = publishWith({
      [CATALOG_PATH]: "undercurrent 24-undercurrent-cockpit.md\n",
      [PLAN_PATH]: PLAN,
    });

    await cockpitCommands["publish"]!.run(found.context);

    const snapshot = JSON.parse(found.out());
    expect({
      keys: Object.keys(snapshot),
      aliases: snapshot.plans[0].steps.map(
        (step: { alias: string }) => step.alias,
      ),
    }).toEqual({
      keys: [
        "schemaVersion",
        "observedAt",
        "generatedAt",
        "plans",
        "services",
        "changes",
      ],
      aliases: ["5001", "5002"],
    });
  });
});

describe("harness cockpit publish --dry-run prints the snapshot of each service that has a plan", () => {
  it("prints one snapshot with the plan block of the service that has a plan, and exits 0", async () => {
    touchedEnv.length = 0;
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const { found } = publishWith({
      [CATALOG_PATH]: "undercurrent 24-undercurrent-cockpit.md\n",
      [PLAN_PATH]: PLAN,
    });

    const code = await cockpitCommands["publish"]!.run(found.context);

    const snapshot = JSON.parse(found.out());
    expect({
      code,
      err: found.err(),
      services: snapshot.services,
      plans: snapshot.plans.map((plan: { service: string }) => plan.service),
    }).toEqual({
      code: 0,
      err: "",
      services: [{ name: "undercurrent", ideas: [], features: [], uptime: {} }],
      plans: ["undercurrent"],
    });
    vi.unstubAllGlobals();
  });

  it("makes no network call and reads no credential from the environment", async () => {
    touchedEnv.length = 0;
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const { found } = publishWith({
      [CATALOG_PATH]: "undercurrent 24-undercurrent-cockpit.md\n",
      [PLAN_PATH]: PLAN,
    });

    await cockpitCommands["publish"]!.run(found.context);

    expect({
      fetchCalls: fetch.mock.calls.length,
      envReads: touchedEnv,
    }).toEqual({
      fetchCalls: 0,
      envReads: [],
    });
    vi.unstubAllGlobals();
  });

  it("reads only the service records, the plan catalog and the plan files it names", async () => {
    const { found, reads } = publishWith({
      [CATALOG_PATH]: "undercurrent 24-undercurrent-cockpit.md\n",
      [PLAN_PATH]: PLAN,
    });

    await cockpitCommands["publish"]!.run(found.context);

    expect(reads).toEqual(["/repo/infra/services", CATALOG_PATH, PLAN_PATH]);
  });
});

const NO_SNAPSHOT_NOTICE =
  "No snapshot is printed; reword that text in the plan, then run the command again.\n";

const REFUSED_SECRETS: [string, string, string[]][] = [
  [
    "a private path",
    "/home/agent/notes",
    [
      `refused: $.plans[0].steps[0].title breaks the rule home-path. Remove the file path that starts at a home folder. ${NO_SNAPSHOT_NOTICE}`,
      `refused: $.plans[0].steps[0].title breaks the rule path-start. Reword a word that starts with /. ${NO_SNAPSHOT_NOTICE}`,
    ],
  ],
  [
    "key material",
    "-----BEGIN OPENSSH PRIVATE KEY-----",
    [
      `refused: $.plans[0].steps[0].title breaks the rule token-fragment. Remove the token prefix or the key header. ${NO_SNAPSHOT_NOTICE}`,
    ],
  ],
];

describe("harness cockpit publish --dry-run refuses to print what the redaction check or the contract refuses", () => {
  it("exits 1, prints no snapshot and names the path when a plan holds a token", async () => {
    const { found } = publishWith({
      [CATALOG_PATH]: "undercurrent 24-undercurrent-cockpit.md\n",
      [PLAN_PATH]: PLAN.replace("Add the probe", "Rotate ghp_abc123"),
    });

    const code = await cockpitCommands["publish"]!.run(found.context);

    expect({ code, out: found.out(), err: found.err() }).toEqual({
      code: 1,
      out: "",
      err: "refused: $.plans[0].steps[0].title breaks the rule token-fragment. Remove the token prefix or the key header. No snapshot is printed; reword that text in the plan, then run the command again.\n",
    });
  });

  it.each(REFUSED_SECRETS)(
    "exits 1, prints no snapshot and names each broken rule when a plan holds %s",
    async (_label, secret, lines) => {
      const { found } = publishWith({
        [CATALOG_PATH]: "undercurrent 24-undercurrent-cockpit.md\n",
        [PLAN_PATH]: PLAN.replace("Add the probe", secret),
      });

      const code = await cockpitCommands["publish"]!.run(found.context);

      expect({ code, out: found.out(), err: found.err() }).toEqual({
        code: 1,
        out: "",
        err: lines.join(""),
      });
    },
  );

  it("exits 1, prints no snapshot and names the field when a title is over 80 characters", async () => {
    const { found } = publishWith({
      [CATALOG_PATH]: "undercurrent 24-undercurrent-cockpit.md\n",
      [PLAN_PATH]: PLAN.replace(
        "Step 0: Add the probe",
        `${"word ".repeat(16)}x`,
      ),
    });

    const code = await cockpitCommands["publish"]!.run(found.context);

    expect({ code, out: found.out(), err: found.err() }).toEqual({
      code: 1,
      out: "",
      err: "$.plans[0].steps[0].title is 81 characters, over the 80-character limit. Shorten it.\n",
    });
  });

  it("exits 1 and names the heading to add when a plan has no Purpose section", async () => {
    const { found } = publishWith({
      [CATALOG_PATH]: "undercurrent 24-undercurrent-cockpit.md\n",
      [PLAN_PATH]: PLAN.replace("## Purpose", "## Aim"),
    });

    const code = await cockpitCommands["publish"]!.run(found.context);

    expect({ code, out: found.out(), err: found.err() }).toEqual({
      code: 1,
      out: "",
      err: 'infra/plans/24-undercurrent-cockpit.md has no Purpose section. Add a "## Purpose" heading with a first sentence under it.\n',
    });
  });
});

describe("harness cockpit publish without --dry-run posts only when COCKPIT_PUBLISH is 1", () => {
  it("exits 1, makes no call and names COCKPIT_PUBLISH when the post step is off", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const { found } = publishWith({}, {});

    const code = await cockpitCommands["publish"]!.run(found.context);

    expect({
      code,
      out: found.out(),
      err: found.err(),
      fetchCalls: fetch.mock.calls.length,
    }).toEqual({
      code: 1,
      out: "",
      err: "The post step is off. Set COCKPIT_PUBLISH=1 to post the snapshot, or run harness cockpit publish --dry-run to print it without posting.\n",
      fetchCalls: 0,
    });
    vi.unstubAllGlobals();
  });
});
