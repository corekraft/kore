import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, test } from "vitest";
import { parse, parseAllDocuments } from "yaml";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const chart = join(root, "infra/charts/image-digest-check");
const scratch = join(root, ".kore", "tmp");

type Check = {
  name: string;
  namespace: string;
  selector: string;
  container: string;
  digest: string;
  source: string;
  entry: string;
};

function firstCheck(): Check {
  const checks = (
    parse(readFileSync(join(chart, "values.yaml"), "utf8")) as {
      checks: Check[];
    }
  ).checks;
  const first = checks[0];
  if (first === undefined) {
    throw new Error(
      "the chart values list no check: add one under checks in infra/charts/image-digest-check/values.yaml",
    );
  }
  return first;
}

const listed: Check = firstCheck();
const otherDigest = `sha256:${"0".repeat(64)}`;

const STUB = `#!/bin/sh
case "$STUB_MODE" in
  match) echo "pod-0 registry.example/platform@$STUB_DIGEST" ;;
  other) echo "pod-0 registry.example/platform@${otherDigest}" ;;
  fail) echo "Error from server (Forbidden): pods is forbidden" >&2; exit 1 ;;
  none) ;;
  no-repository-digest) echo "pod-0 $STUB_DIGEST" ;;
  not-started) echo "pod-0 " ;;
esac
`;

const workDirs: string[] = [];

afterEach(() => {
  for (const dir of workDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function newWorkDir(): string {
  mkdirSync(scratch, { recursive: true });
  const dir = mkdtempSync(join(scratch, "image-digest-check-"));
  workDirs.push(dir);
  return dir;
}

function helmTemplate(flags: string[]): string {
  return execFileSync(
    "helm",
    ["template", "image-digest-check", chart, ...flags],
    {
      encoding: "utf8",
      cwd: root,
    },
  );
}

function renderWithChecks(checks: unknown[]): string {
  const dir = newWorkDir();
  const values = join(dir, "values.json");
  writeFileSync(values, JSON.stringify({ checks }));
  return helmTemplate(["--set", "enabled=true", "-f", values]);
}

function renderedScript(checks?: unknown[]): string {
  const text =
    checks === undefined
      ? helmTemplate(["--set", "enabled=true"])
      : renderWithChecks(checks);
  const configMap = parseAllDocuments(text)
    .map((doc) => doc.toJSON())
    .find((doc) => doc?.kind === "ConfigMap");
  return configMap.data["check.sh"];
}

function runScript(mode: string, checks?: unknown[]) {
  const dir = newWorkDir();
  const bin = join(dir, "bin");
  mkdirSync(bin);
  writeFileSync(join(dir, "check.sh"), renderedScript(checks));
  writeFileSync(join(bin, "kubectl"), STUB, { mode: 0o755 });
  const result = spawnSync("/bin/sh", [join(dir, "check.sh")], {
    env: {
      PATH: `${bin}:${process.env["PATH"] ?? ""}`,
      STUB_MODE: mode,
      STUB_DIGEST: listed.digest,
    },
    encoding: "utf8",
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

describe("the image digest check run: a running digest is compared with git", () => {
  test("passes when the running digest equals the digest that git names", () => {
    const run = runScript("match");
    expect(run.output).toContain(
      `${listed.name}: pod pod-0 runs ${listed.digest}, as git names`,
    );
    expect(run.status).toBe(0);
  });

  test("fails and names the image when the running digest differs", () => {
    const run = runScript("other");
    expect(run.output).toContain(
      `${listed.name}: pod pod-0 runs ${otherDigest}, but git names ${listed.digest}`,
    );
    expect(run.status).toBe(1);
  });

  test("fails and names the image when kubectl cannot read the pods", () => {
    const run = runScript("fail");
    expect(run.output).toContain(
      `${listed.name}: kubectl cannot read the pods in ${listed.namespace}`,
    );
    expect(run.output).toContain("Forbidden");
    expect(run.status).toBe(1);
  });

  test("fails and names the image when no pod matches the label", () => {
    const run = runScript("none");
    expect(run.output).toContain(
      `${listed.name}: no pod in ${listed.namespace} matches the label ${listed.selector}`,
    );
    expect(run.status).toBe(1);
  });

  test("fails and names the image when the image ID has no repository digest", () => {
    const run = runScript("no-repository-digest");
    expect(run.output).toContain(
      `${listed.name}: pod pod-0 runs ${listed.digest}, which has no repository digest`,
    );
    expect(run.status).toBe(1);
  });

  test("fails and names the image when a pod has no image ID yet", () => {
    const run = runScript("not-started");
    expect(run.output).toContain(
      `${listed.name}: pod pod-0 has no image ID for container ${listed.container}`,
    );
    expect(run.status).toBe(1);
  });

  test("fails and names the image when its expected digest is empty", () => {
    const run = runScript("match", [{ ...listed, digest: "" }]);
    expect(run.output).toContain(
      `${listed.name}: the expected digest is empty`,
    );
    expect(run.status).toBe(1);
  });

  test("fails when the list of checks is empty", () => {
    const run = runScript("match", []);
    expect(run.output).toContain("the list of checks is empty");
    expect(run.status).toBe(1);
  });
});

describe("the image digest check render: each listed namespace, and no more", () => {
  test("with the flag off, the local render makes no object", () => {
    expect(helmTemplate(["--set", "enabled=false"]).trim()).toBe("");
  });

  test("gives one Role and one RoleBinding per listed namespace, granting get and list on pods only", () => {
    const other: Check = {
      ...listed,
      name: "second-image",
      namespace: "second-namespace",
      selector: "app=second",
      entry: "second-image",
    };
    const docs = parseAllDocuments(renderWithChecks([listed, other])).map(
      (doc) => doc.toJSON(),
    );
    const roles = docs.filter((doc) => doc?.kind === "Role");
    const bindings = docs.filter((doc) => doc?.kind === "RoleBinding");
    expect(
      roles
        .map((role) => role.metadata.namespace)
        .sort((a, b) => a.localeCompare(b)),
    ).toEqual([listed.namespace, other.namespace]);
    expect(
      bindings
        .map((binding) => binding.metadata.namespace)
        .sort((a, b) => a.localeCompare(b)),
    ).toEqual([listed.namespace, other.namespace]);
    for (const role of roles) {
      expect(role.rules).toEqual([
        { apiGroups: [""], resources: ["pods"], verbs: ["get", "list"] },
      ]);
    }
  });

  test("makes no ClusterRole and no ClusterRoleBinding", () => {
    const kinds = parseAllDocuments(
      helmTemplate(["--set", "enabled=true"]),
    ).map((doc) => doc.toJSON()?.kind);
    expect(kinds).not.toContain("ClusterRole");
    expect(kinds).not.toContain("ClusterRoleBinding");
  });

  test("renders no Secret", () => {
    const kinds = parseAllDocuments(
      helmTemplate(["--set", "enabled=true"]),
    ).map((doc) => doc.toJSON()?.kind);
    expect(kinds).not.toContain("Secret");
  });

  test("renders a script that reads no Secret, runs no kubectl logs and runs no kubectl exec", () => {
    const script = renderedScript();
    expect(script).not.toMatch(/secrets?\b/);
    expect(script).not.toMatch(/\blogs?\b/);
    expect(script).not.toMatch(/\bexec\b/);
  });

  test("runs as the image-digest-check service account, which the chart renders once", () => {
    const docs = parseAllDocuments(
      helmTemplate(["--set", "enabled=true"]),
    ).map((doc) => doc.toJSON());
    const cronjob = docs.find((doc) => doc?.kind === "CronJob");
    expect(cronjob.spec.jobTemplate.spec.template.spec.serviceAccountName).toBe(
      "image-digest-check",
    );
    const serviceAccounts = docs.filter(
      (doc) => doc?.kind === "ServiceAccount",
    );
    expect(serviceAccounts).toHaveLength(1);
    expect(serviceAccounts[0].metadata.name).toBe("image-digest-check");
  });
});
