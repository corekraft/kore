import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { parse } from "yaml";
import {
  findRoot,
  loadRepository,
  type Repository,
} from "../../src/config/index.js";
import { platformRender } from "../../src/platform/index.js";
import { ProcessRunner } from "../../src/runtime/index.js";
import {
  documents,
  hostList,
  id,
  rendered,
} from "./agent-substrate-egress-support.js";

const component = "kore-agent-substrate";
const list = "apps/agent-runtime/src/main/resources/sandbox-egress-hosts.txt";
const catalogFlags = "infra/catalog/flags.yaml";
const nonprodSubstrateValues =
  "infra/environments/nonprod/values/agent-substrate.yaml";
const root = await findRoot();
const made: string[] = [];

type Changes = Record<string, string | null>;

async function temporary(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "egress-hosts-"));
  made.push(directory);
  return directory;
}

async function link(from: string, to: string, changes: Changes) {
  for (const name of await readdir(from)) {
    const under = Object.entries(changes)
      .filter(([path]) => path.startsWith(`${name}/`))
      .map(([path, content]) => [path.slice(name.length + 1), content]);
    if (under.length > 0) {
      await mkdir(join(to, name));
      await link(join(from, name), join(to, name), Object.fromEntries(under));
    } else if (!(name in changes)) {
      await symlink(join(from, name), join(to, name));
    } else if (changes[name] !== null) {
      await writeFile(join(to, name), changes[name]!);
    }
  }
}

async function switchedOn(changes: Changes = {}) {
  const manifest = parse(await readFile(join(root, catalogFlags), "utf8")) as {
    flags: { name: string; notApplicable?: string[] }[];
  };
  const substrate = manifest.flags.find(
    ({ name }) => name === "agent-substrate",
  )!;
  substrate.notApplicable = substrate.notApplicable!.filter(
    (name) => name !== "nonprod",
  );
  const substrateValues = parse(
    await readFile(join(root, nonprodSubstrateValues), "utf8"),
  ) as Record<string, unknown>;
  const sandboxMirror =
    "ghcr.io/corekraft/kore/mirror/agent-runtime-agent-sandbox";
  const image = `${sandboxMirror}@sha256:15e77756a14466f0469356fd7e41ce44b6cad3dbba27ce8d80ee6d03713220cd`;
  const shadow = await temporary();
  await link(root, shadow, {
    ...changes,
    [catalogFlags]: JSON.stringify(manifest),
    [nonprodSubstrateValues]: JSON.stringify({
      ...substrateValues,
      setup: { mirror: "ghcr.io/corekraft/kore/mirror/agent-runtime-service" },
      sandbox: { image, mirror: sandboxMirror },
    }),
  });
  return loadRepository("nonprod", shadow, {
    features: { "agent-runtime-service": true, "agent-substrate": true },
  });
}

function namesListed(node: unknown): string[] {
  if (typeof node !== "object" || node === null) {
    return [];
  }
  const { input, exact_match_map: exact } = node as {
    input?: { name?: string };
    exact_match_map?: { map: Record<string, unknown> };
  };
  return input?.name === "server_name"
    ? Object.keys(exact!.map)
    : Object.values(node).flatMap(namesListed);
}

async function renderedHosts(repository: Repository): Promise<string[]> {
  const substrate = structuredClone(
    repository.catalog.components.find(({ name }) => name === component)!,
  );
  delete substrate.featureFlag;
  const output = await temporary();
  await platformRender(
    {
      ...repository,
      catalog: {
        ...repository.catalog,
        components: [{ ...substrate, dependencies: [] }],
      },
    },
    new ProcessRunner(),
    output,
    { offline: true },
  );
  const gateway = documents(
    await readFile(join(output, `${component}.yaml`), "utf8"),
  ).find((manifest) => id(manifest) === "Deployment/atenet-egress")!;
  const args = gateway.spec!.template!.spec.containers.find(
    ({ name }) => name === "envoy",
  )!.args!;
  const envoy = documents(args[args.indexOf("--config-yaml") + 1]!);
  return namesListed(envoy);
}

afterAll(async () => {
  for (const directory of made) {
    await rm(directory, { recursive: true, force: true });
  }
});

test("renders no host for the egress gateway from the nonprod overlay as it is, with the service feature off", async () => {
  const repository = await loadRepository("nonprod");

  expect(repository.environment.features).toMatchObject({
    "agent-runtime-service": false,
  });
  expect(await renderedHosts(repository)).toEqual([]);
});

test("renders exactly the hosts of the service's list from the nonprod overlay with the service feature on", async () => {
  const lines = (await readFile(join(root, list), "utf8"))
    .split("\n")
    .filter(Boolean);

  expect(lines).toHaveLength(4);
  const hosts = await renderedHosts(await switchedOn());
  expect(hosts.sort()).toEqual(lines.sort());
});

test.each([
  ["is empty", ""],
  ["is missing", null],
])(
  "stops at load, before any install, and names the list, when the list %s",
  async (_, content) => {
    await expect(switchedOn({ [list]: content })).rejects.toThrow(list);
  },
);

test.each(["*.example.test", "203.0.113.7", "example.test:443"])(
  "refuses the line %s both at load and in the chart",
  async (line) => {
    await expect(switchedOn({ [list]: `${line}\n` })).rejects.toThrow(
      `holds "${line}"`,
    );
    await expect(rendered(hostList([line]))).rejects.toThrow(
      "egress.hosts holds",
    );
  },
);
