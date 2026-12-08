import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, expect, test } from "vitest";
import { findRoot } from "../../../src/config/index.js";

const run = promisify(execFile);
const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;

const flagsOn = { "auth.new-checkout": true, "auth.beta-search": false };
const flagsOff = { "auth.new-checkout": false, "auth.beta-search": true };

const scratch = await mkdtemp(join(tmpdir(), "flag-state-render-"));
afterAll(() => rm(scratch, { recursive: true, force: true }));

let written = 0;

async function stateFile(text: string): Promise<string> {
  written += 1;
  const path = join(scratch, `auth-${written}.json`);
  await writeFile(path, text);
  return path;
}

async function workload(stateValues?: string): Promise<string[]> {
  const root = await findRoot();
  const values = stateValues === undefined ? [] : ["-f", stateValues];
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, "infra/charts/golden-path-workload"),
    "--set",
    "service=auth",
    "--set",
    `frontend.image=${frontend}`,
    "--set",
    `bff.image=${bff}`,
    ...values,
  ]);
  return stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));
}

const named = (docs: string[], kind: string, name: string) =>
  docs.find(
    (doc) =>
      new RegExp(`^kind: ${kind}$`, "m").test(doc) &&
      doc.includes(`\n  name: ${name}\n`),
  ) ?? "";

const flagsConfigMap = (docs: string[]) =>
  named(docs, "ConfigMap", "auth-flags");

const flagsJson = (configMap: string) => {
  const match = /^  flags\.json: (".*")$/m.exec(configMap);
  if (!match) {
    throw new Error(`no flags.json key in ConfigMap:\n${configMap}`);
  }
  const quoted: unknown = JSON.parse(match[1]!);
  if (typeof quoted !== "string") {
    throw new Error(`flags.json is not a quoted string:\n${configMap}`);
  }
  const flags: unknown = JSON.parse(quoted);
  return flags;
};

const stateText = (flags: Record<string, boolean>) => JSON.stringify({ flags });

const goldenFile =
  "tools/kore/integration/contracts/app-flags/fixtures/flag-state-render.golden.yaml";

const documents = (text: string) =>
  text
    .split(/^---$/m)
    .map((doc) => doc.replace(/^# Source: .*\n/m, "").trim())
    .filter((doc) => /^kind:/m.test(doc));

test("a state file of declared flags renders exactly its golden file: the ConfigMap, the directory mount and no subPath", async () => {
  const root = await findRoot();
  const docs = await workload(await stateFile(stateText(flagsOn)));
  const golden = await readFile(join(root, goldenFile), "utf8");
  expect(documents(docs.join("\n---\n"))).toEqual(documents(golden));
  expect(golden).not.toContain("subPath");
});

test("a state file of declared flags renders a ConfigMap holding exactly those flags", async () => {
  const docs = await workload(await stateFile(stateText(flagsOn)));
  expect(flagsJson(flagsConfigMap(docs))).toEqual(flagsOn);
});

test("the BFF mounts the state's ConfigMap as a directory at /etc/kore/flags, never through subPath", async () => {
  const docs = await workload(await stateFile(stateText(flagsOn)));
  const bffDeployment = named(docs, "Deployment", "auth-bff");
  expect(bffDeployment).toContain("mountPath: /etc/kore/flags");
  expect(bffDeployment).toMatch(
    /name: auth-flags\n\s+configMap:|configMap:\n\s+name: auth-flags/,
  );
  expect(docs.join("\n")).not.toContain("subPath");
});

test("a change to the state alone changes the ConfigMap and no other rendered object", async () => {
  const on = await workload(await stateFile(stateText(flagsOn)));
  const off = await workload(await stateFile(stateText(flagsOff)));
  expect(flagsJson(flagsConfigMap(on))).toEqual(flagsOn);
  expect(flagsJson(flagsConfigMap(off))).toEqual(flagsOff);
  const withoutConfigMap = (docs: string[]) =>
    docs.filter((doc) => !/^kind: ConfigMap$/m.test(doc));
  expect(withoutConfigMap(on)).toEqual(withoutConfigMap(off));
});
