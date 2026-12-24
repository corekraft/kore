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
import { findRoot, loadRepository } from "../../src/config/index.js";
import { platformRender } from "../../src/platform/index.js";
import { ProcessRunner } from "../../src/runtime/index.js";
import { documents, id } from "./agent-substrate-egress-support.js";

const component = "kore-agent-substrate";
const list = "apps/agent-runtime/src/main/resources/sandbox-egress-hosts.txt";
const state = "infra/environments/nonprod/flags/agent-runtime.json";
const root = await findRoot();
const made: string[] = [];

type Changes = Record<string, string | null>;

const flag = (on: boolean) =>
  JSON.stringify({ flags: { "agent-runtime.substrate": on } });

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

async function repositoryWith(changes: Changes) {
  const shadow = await temporary();
  await link(root, shadow, changes);
  return loadRepository("nonprod", shadow);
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

async function renderedHosts(changes: Changes): Promise<string[]> {
  const repository = await repositoryWith(changes);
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

test("renders no host for the egress gateway while the service flag is off", async () => {
  expect(await renderedHosts({ [state]: flag(false) })).toEqual([]);
});

test("renders exactly the hosts of the service's list while the service flag is on", async () => {
  const lines = (await readFile(join(root, list), "utf8"))
    .split("\n")
    .filter(Boolean);

  expect(lines.length).toBeGreaterThan(0);
  const rendered = await renderedHosts({ [state]: flag(true) });
  expect(rendered.sort()).toEqual(lines.sort());
});

test.each([
  ["is empty", ""],
  ["is missing", null],
])(
  "stops before any install, and names the list, when the list %s",
  async (_, content) => {
    await expect(
      repositoryWith({ [state]: flag(true), [list]: content }),
    ).rejects.toThrow(list);
  },
);

test.each(["*.example.test", "203.0.113.7", "example.test:443"])(
  "leaves the line %s of the list to the chart, which refuses it",
  async (line) => {
    await expect(
      renderedHosts({ [state]: flag(true), [list]: `${line}\n` }),
    ).rejects.toThrow("egress.hosts holds");
  },
);
