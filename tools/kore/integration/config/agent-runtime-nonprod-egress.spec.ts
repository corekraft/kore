import { resolve4 } from "node:dns/promises";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { BlockList } from "node:net";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { findRoot, loadRepository } from "../../src/config/index.js";
import {
  digest,
  rendered,
  withService,
} from "./agent-runtime-component-support.js";

const valuesFile = "infra/environments/nonprod/values/agent-runtime.yaml";
const hostList = "apps/agent-runtime/src/main/resources/github-hosts.txt";
const compare = process.env["KORE_CHECK_GITHUB_RANGES"] === "1";
const hostsKnown = existsSync(join(await findRoot(), hostList));

interface EgressRule {
  to: { ipBlock?: { cidr: string } }[];
  ports: { protocol: string; port: number }[];
}

async function addressRules(environment: string): Promise<EgressRule[]> {
  const repository = withService(await loadRepository(environment));
  const manifests = await rendered(
    repository,
    "kore-agent-runtime",
    "--set-string",
    `image.digest=${digest}`,
  );
  const policy = manifests.find(({ kind }) => kind === "NetworkPolicy");
  return (policy?.spec as { egress: EgressRule[] }).egress.filter((rule) =>
    rule.to.some((peer) => peer.ipBlock),
  );
}

async function ranges(): Promise<string[]> {
  const root = await findRoot();
  const values = parse(await readFile(join(root, valuesFile), "utf8")) as {
    egressAllow: EgressRule[];
  };
  return values.egressAllow.flatMap((rule) =>
    rule.to.flatMap((peer) => peer.ipBlock?.cidr ?? []),
  );
}

test("the platform plan of nonprod lets the service reach four GitHub ranges on TCP 443, and no other address", async () => {
  expect(await addressRules("nonprod")).toEqual([
    {
      to: [
        { ipBlock: { cidr: "140.82.112.0/20" } },
        { ipBlock: { cidr: "192.30.252.0/22" } },
        { ipBlock: { cidr: "185.199.108.0/22" } },
        { ipBlock: { cidr: "143.55.64.0/20" } },
      ],
      ports: [{ protocol: "TCP", port: 443 }],
    },
  ]);
});

test.each(["vps", "prod"])(
  "the platform plan of %s gives the service no rule to an address",
  async (environment) => {
    expect(await addressRules(environment)).toEqual([]);
  },
);

test.runIf(compare)(
  "api.github.com/meta still names each GitHub range of kore-nonprod",
  async () => {
    const listed = await ranges();

    const answer = await fetch("https://api.github.com/meta", {
      headers: { "user-agent": "kore" },
    });
    expect(
      answer.status,
      "api.github.com/meta gave no list. Run mise run github-ranges-compare again.",
    ).toBe(200);
    const meta = (await answer.json()) as { api: string[]; git: string[] };

    expect(listed.length).toBeGreaterThan(0);
    expect(
      listed.filter(
        (range) => !meta.api.includes(range) && !meta.git.includes(range),
      ),
      `GitHub no longer names these ranges for its API or for Git. Tell agent-runtime before platform up, and do not widen a range. The ranges are in ${valuesFile}.`,
    ).toEqual([]);
  },
);

test.runIf(compare && hostsKnown)(
  "each host of the service answers only with addresses inside the GitHub ranges of kore-nonprod",
  async () => {
    const root = await findRoot();
    const hosts = (await readFile(join(root, hostList), "utf8"))
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    const inside = new BlockList();
    for (const range of await ranges()) {
      const [address, prefix] = range.split("/");
      inside.addSubnet(address!, Number(prefix));
    }

    const outside = await Promise.all(
      hosts.map(async (host) =>
        (await resolve4(host))
          .filter((address) => !inside.check(address))
          .map((address) => `${host} answers with ${address}`),
      ),
    );

    expect(hosts.length).toBeGreaterThan(0);
    expect(
      outside.flat(),
      `Outside the GitHub ranges of kore-nonprod: ${outside.flat().join(", ")}. Tell agent-runtime the host and the address, and do not widen a range.`,
    ).toEqual([]);
  },
);
