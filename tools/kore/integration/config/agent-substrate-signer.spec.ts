import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const signers = [
  "servicedns.podcert.ate.dev",
  "podidentity.podcert.ate.dev",
  "postgres.podcert.ate.dev",
];

interface Rule {
  resources?: string[];
  resourceNames?: string[];
  verbs: string[];
}

async function signerRules(): Promise<Rule[]> {
  const { stdout } = await run("helm", [
    "template",
    "signer",
    join(await findRoot(), "infra/charts/platform-substrate-signer"),
  ]);
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as { kind: string; rules?: Rule[] })
    .filter(({ kind }) => kind === "ClusterRole")
    .flatMap(({ rules }) => rules!)
    .filter(({ resources }) => resources!.includes("signers"));
}

async function may(verb: string, signer: string): Promise<boolean> {
  const domain = signer.split("/")[0];
  return (await signerRules()).some(
    ({ verbs, resourceNames }) =>
      verbs.includes(verb) &&
      (!resourceNames ||
        resourceNames.includes(signer) ||
        resourceNames.includes(`${domain}/*`)),
  );
}

test.each(signers.flatMap((domain) => [["sign", domain], ["attest", domain]]))(
  "lets the certificate signer %s for %s/identity and refuses each other signer of that domain",
  async (verb, domain) => {
    expect(await may(verb!, `${domain}/identity`)).toBe(true);
    expect(await may(verb!, `${domain}/other`)).toBe(false);
  },
);

test("lets the certificate signer use no other signer", async () => {
  expect((await signerRules()).flatMap((rule) => rule.resourceNames)).toEqual(
    signers.map((domain) => `${domain}/identity`),
  );
});
