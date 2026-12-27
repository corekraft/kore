import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const valuesFile = "infra/environments/nonprod/values/agent-runtime.yaml";
const compare = process.env["KORE_CHECK_GITHUB_RANGES"] === "1";

interface EgressRule {
  to: { ipBlock?: { cidr: string } }[];
  ports: { protocol: string; port: number }[];
}

async function egress(...args: string[]): Promise<EgressRule[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "agent-runtime",
    join(root, "apps/agent-runtime/charts/workload"),
    ...args,
  ]);
  const policy = parseAllDocuments(stdout)
    .map((document) => document.toJS() as Record<string, unknown> | null)
    .find((manifest) => manifest?.["kind"] === "NetworkPolicy");
  expect(policy, "the chart renders no NetworkPolicy").toBeDefined();
  return (policy!["spec"] as { egress: EgressRule[] }).egress;
}

test("on kore-nonprod the service also reaches four GitHub ranges on TCP 443, and no other address", async () => {
  const root = await findRoot();
  const everywhere = await egress();

  const onNonprod = await egress("-f", join(root, valuesFile));

  expect(onNonprod).toEqual([
    ...everywhere,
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

test.runIf(compare)(
  "api.github.com/meta still names each GitHub range of kore-nonprod",
  async () => {
    const root = await findRoot();
    const values = parse(
      await readFile(join(root, valuesFile), "utf8"),
    ) as { egressAllow: EgressRule[] };
    const ranges = values.egressAllow.flatMap((rule) =>
      rule.to.flatMap((peer) => peer.ipBlock?.cidr ?? []),
    );

    const answer = await fetch("https://api.github.com/meta", {
      headers: { "user-agent": "kore" },
    });
    expect(
      answer.status,
      "api.github.com/meta gave no list. Run mise run github-ranges-compare again.",
    ).toBe(200);
    const meta = (await answer.json()) as { api: string[]; git: string[] };

    expect(ranges.length).toBeGreaterThan(0);
    expect(
      ranges.filter(
        (range) => !meta.api.includes(range) && !meta.git.includes(range),
      ),
      `GitHub no longer names these ranges for its API or for Git. Tell agent-runtime before platform up, and do not widen a range. The ranges are in ${valuesFile}.`,
    ).toEqual([]);
  },
);
