import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);

interface Deployment {
  kind: string;
  spec: {
    template: {
      spec: { containers: { env: { name: string; value?: string }[] }[] };
    };
  };
}

const nonprod = "infra/environments/nonprod/values/agent-runtime.yaml";

async function limitsOfThePod(
  limits?: unknown,
  valuesFile?: string,
): Promise<unknown> {
  const { stdout } = await run("helm", [
    "template",
    "agent-runtime",
    join(await findRoot(), "apps/agent-runtime/charts/workload"),
    ...(limits
      ? ["--set-json", `serviceLimits=${JSON.stringify(limits)}`]
      : []),
    ...(valuesFile ? ["-f", join(await findRoot(), valuesFile)] : []),
  ]);
  const deployment = parseAllDocuments(stdout)
    .map((document) => document.toJS() as Deployment | null)
    .find((manifest) => manifest?.kind === "Deployment")!;
  const env = deployment.spec.template.spec.containers[0]!.env.find(
    (entry) => entry.name === "SPRING_APPLICATION_JSON",
  );
  return env && (JSON.parse(env.value!) as unknown);
}

test("with no limit in the values, the chart changes no limit of the service", async () => {
  expect(await limitsOfThePod()).toBeUndefined();
});

test("each limit in the values reaches the pod of the service", async () => {
  const limits = {
    sizes: { standard: { vcpu: 2, "memory-gib": 4 } },
    "shape-limits": { vcpu: { max: 4 } },
    "warm-pool": 0,
    quotas: { factory: 4 },
    "quotas-default": 1,
    expiry: { "idle-hours": 1 },
  };

  expect(await limitsOfThePod(limits)).toEqual({ "agent-runtime": limits });
});

interface Tree {
  [name: string]: Tree;
}

async function repositoryYaml(path: string): Promise<Tree> {
  return parse(await readFile(join(await findRoot(), path), "utf8")) as Tree;
}

function namesTheServiceDoesNotHave(set: Tree, defaults: Tree): string[] {
  const unknown = (path: string, of: Tree = {}, known: Tree = {}) =>
    Object.keys(of)
      .filter((name) => !(name in known))
      .map((name) => `${path}.${name}`);
  const fields = Object.values(defaults["sizes"]!)[0]!;
  return [
    ...unknown("expiry", set["expiry"], defaults["expiry"]),
    ...unknown("shape-limits", set["shape-limits"], defaults["shape-limits"]),
    ...Object.entries(set["shape-limits"] ?? {}).flatMap(([name, bounds]) =>
      typeof bounds === "object"
        ? unknown(
            `shape-limits.${name}`,
            bounds,
            defaults["shape-limits"]![name],
          )
        : [],
    ),
    ...Object.entries(set["sizes"] ?? {}).flatMap(([name, size]) =>
      unknown(`sizes.${name}`, size, fields),
    ),
  ];
}

test("on kore-nonprod one agent sandbox of factory is the quota, and no warm one starts", async () => {
  expect(await limitsOfThePod(undefined, nonprod)).toEqual({
    "agent-runtime": {
      quotas: { factory: 1 },
      "quotas-default": 0,
      "warm-pool": 0,
    },
  });
});

test("each lower name of a limit that kore-nonprod sets is a name of the service", async () => {
  const application = await repositoryYaml(
    "apps/agent-runtime/src/main/resources/application.yaml",
  );
  const defaults = application["agent-runtime"]!;
  const values = await repositoryYaml(nonprod);
  const wrong = parse(
    "{expiry: {idle-hour: 1}, shape-limits: {vcpu: {most: 4}}, sizes: {live: {memory: 6}}}",
  ) as Tree;

  expect(namesTheServiceDoesNotHave(wrong, defaults)).toEqual([
    "expiry.idle-hour",
    "shape-limits.vcpu.most",
    "sizes.live.memory",
  ]);
  expect(
    namesTheServiceDoesNotHave(values["serviceLimits"] ?? {}, defaults),
  ).toEqual([]);
});

test("the chart refuses a name in the limits that is not a limit of the service", async () => {
  await expect(
    limitsOfThePod({ kubernetes: { "base-url": "https://example.invalid" } }),
  ).rejects.toThrow(
    /serviceLimits\.kubernetes is not a limit of the service\. Set sizes, shape-limits, warm-pool, quotas, quotas-default or expiry/,
  );
});
