import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { withoutSourceHeaders } from "./golden-source-headers-support.js";

const run = promisify(execFile);
const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;
const fixtures = "tools/kore/integration/config/fixtures";
const flagsOn = { "new-checkout": true, "beta-search": false };
const flagsOff = { "new-checkout": false, "beta-search": true };

async function workload(...set: string[]): Promise<string[]> {
  const root = await findRoot();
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
    ...set,
  ]);
  return stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));
}

const flags = (value: Record<string, boolean>) => [
  "--set-json",
  `flags=${JSON.stringify(value)}`,
];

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
  return JSON.parse(JSON.parse(match[1]!) as string) as unknown;
};

test("with flags set the service renders one ConfigMap keyed flags.json with the flag map", async () => {
  const docs = await workload(...flags(flagsOn));
  const configMap = flagsConfigMap(docs);
  expect(configMap).toContain("kind: ConfigMap");
  expect(flagsJson(configMap)).toEqual(flagsOn);
});

test("the BFF mounts the flags ConfigMap as a directory at /etc/kore/flags, never through subPath", async () => {
  const docs = await workload(...flags(flagsOn));
  const bffDeployment = named(docs, "Deployment", "auth-bff");
  expect(bffDeployment).toContain("mountPath: /etc/kore/flags");
  expect(bffDeployment).toMatch(
    /name: auth-flags\n\s+configMap:|configMap:\n\s+name: auth-flags/,
  );
  expect(docs.join("\n")).not.toContain("subPath");
});

test("the static frontend gets no flags mount", async () => {
  const docs = await workload(...flags(flagsOn));
  expect(named(docs, "Deployment", "auth-frontend")).not.toContain(
    "/etc/kore/flags",
  );
  expect(named(docs, "Deployment", "auth-frontend")).not.toContain(
    "auth-flags",
  );
});

test("an empty flags map renders the ConfigMap as {}, so every flag reads as off", async () => {
  const docs = await workload(...flags({}));
  expect(flagsJson(flagsConfigMap(docs))).toEqual({});
});

test("with no flags value nothing of the flags renders, so the flag-off render is unchanged", async () => {
  const docs = await workload();
  expect(flagsConfigMap(docs)).toBe("");
  expect(docs.join("\n")).not.toContain("/etc/kore/flags");
  expect(docs.join("\n")).not.toContain("auth-flags");
});

test("a change to flags alone changes the ConfigMap and no field of any Deployment", async () => {
  const on = await workload(...flags(flagsOn));
  const off = await workload(...flags(flagsOff));
  expect(flagsJson(flagsConfigMap(on))).toEqual(flagsOn);
  expect(flagsJson(flagsConfigMap(off))).toEqual(flagsOff);
  expect(named(on, "Deployment", "auth-bff")).toEqual(
    named(off, "Deployment", "auth-bff"),
  );
  expect(named(on, "Deployment", "auth-frontend")).toEqual(
    named(off, "Deployment", "auth-frontend"),
  );
});

test("with sign-in and flags both on the BFF container mounts both volumes in one list and the pod declares each volume once", async () => {
  const docs = await workload(
    ...flags(flagsOn),
    "--set",
    "signin.enabled=true",
    "--set",
    "signin.issuerUri=https://issuer.kore.internal",
    "--set",
    "ingress.host=auth.kore.internal",
    "--set",
    "ingress.gatewayClassName=agentgateway",
    "--set",
    "ingress.issuer=kore-local-ca",
  );
  const bffDeployment = named(docs, "Deployment", "auth-bff");
  expect(bffDeployment).toContain(
    "- {name: truststore, mountPath: /truststore, readOnly: true}\n            - {name: flags, mountPath: /etc/kore/flags, readOnly: true}\n",
  );
  expect(bffDeployment.match(/^ {6}volumes:$/gm)).toHaveLength(1);
  expect(bffDeployment.match(/- name: flags\n\s+configMap:/g)).toHaveLength(1);
  expect(bffDeployment).toMatch(/configMap:\n\s+name: auth-flags/);
});

test("a flags render with a flag set renders as its golden fixture", async () => {
  const root = await findRoot();
  const docs = await workload(...flags(flagsOn));
  expect(withoutSourceHeaders(docs.join("\n---\n")).trimEnd()).toBe(
    withoutSourceHeaders(
      await readFile(
        join(root, `${fixtures}/golden-path-workload-flags.golden.yaml`),
        "utf8",
      ),
    ).trimEnd(),
  );
});
