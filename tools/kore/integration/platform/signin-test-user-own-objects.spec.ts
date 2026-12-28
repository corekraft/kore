import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";
import { cleanGitEnv } from "../ticket-result/git-env-support.js";

const component = "kore-signin-test-user";
const flag = "signin-test-user-proof";
const timeout = 120_000;

interface Scenario {
  userExists: boolean;
  secretExists: boolean;
  userCreate: number;
}

async function renderLocalWithFlagOn(): Promise<string> {
  const repository = await loadRepository("local");
  repository.environment.features = {
    ...repository.environment.features,
    [flag]: true,
  };
  const found = repository.catalog.components.find(
    (candidate) => candidate.name === component,
  );
  if (found === undefined) {
    throw new Error(
      `no component named ${component} in the catalog: add it to infra/catalog/components.yaml with featureFlag ${flag}`,
    );
  }
  return execFileSync(
    "helm",
    withAbsoluteChart(repository, found, helmTemplateArgs(repository, found)),
    { cwd: repository.root, encoding: "utf8" },
  );
}

function checkScript(rendered: string): string {
  const lines = rendered.split("\n");
  const start = lines.indexOf("  check.sh: |");
  if (start < 0) {
    throw new Error(
      "the rendered chart has no check.sh in its ConfigMap: the flag must be on for this spec",
    );
  }
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line === "") {
      body.push("");
      continue;
    }
    if (!line.startsWith("    ")) {
      break;
    }
    body.push(line.slice(4));
  }
  return body.join("\n");
}

function curlStub(log: string, scenario: Scenario): string {
  return [
    "#!/bin/sh",
    'out=""; prev=""; want=0',
    'for arg in "$@"; do',
    '  case "$prev" in -o) out="$arg" ;; esac',
    '  if [ "$arg" = "-w" ]; then want=1; fi',
    '  prev="$arg"',
    "done",
    `echo "$*" >> ${log}`,
    "code=200; body=''",
    'case "$*" in',
    "  *kubernetes.default.svc*)",
    '    case "$*" in',
    `      *"-X POST"*"/users"*) code=${scenario.userCreate} ;;`,
    '      *"-X POST"*"/secrets"*) code=201 ;;',
    '      *"-X DELETE"*) code=200 ;;',
    `      *"/users/signin-check-proof"*) if [ ${scenario.userExists ? 1 : 0} = 1 ]; then body='{"type":"Ready","status":"True"}'; else code=404; body='{}'; fi ;;`,
    `      *"/secrets/signin-test-password"*) if [ ${scenario.secretExists ? 1 : 0} = 1 ]; then code=200; else code=404; fi ;;`,
    "      *) code=404 ;;",
    "    esac ;;",
    "esac",
    'if [ -n "$out" ] && [ "$out" != /dev/null ]; then printf \'%s\' "$body" > "$out"; fi',
    'if [ "$want" = 1 ]; then printf \'%s\' "$code"; fi',
    "exit 0",
    "",
  ].join("\n");
}

interface Run {
  calls: string[];
  status: number | null;
  output: string;
}

function runCheck(script: string, scenario: Scenario): Run {
  const dir = mkdtempSync(join(tmpdir(), "signin-own-objects-"));
  const sa = join(dir, "sa");
  const localCa = join(dir, "local-ca");
  const tmp = join(dir, "tmp");
  const bin = join(dir, "bin");
  for (const path of [sa, localCa, tmp, bin]) {
    mkdirSync(path);
  }
  const log = join(dir, "calls.log");
  const system = join(dir, "system.crt");
  writeFileSync(join(sa, "token"), "token");
  writeFileSync(join(sa, "ca.crt"), "api");
  writeFileSync(system, "system\n");
  writeFileSync(join(localCa, "bundle.crt"), "local\n");
  const rewritten = script
    .replaceAll("/tmp/", `${tmp}/`)
    .replaceAll("/var/run/secrets/kubernetes.io/serviceaccount", sa)
    .replaceAll("/local-ca/bundle.crt", join(localCa, "bundle.crt"))
    .replaceAll("/etc/ssl/certs/ca-certificates.crt", system);
  writeFileSync(join(dir, "check.sh"), rewritten);
  writeFileSync(join(bin, "curl"), curlStub(log, scenario));
  writeFileSync(join(bin, "sleep"), "#!/bin/sh\nexit 0\n");
  chmodSync(join(bin, "curl"), 0o755);
  chmodSync(join(bin, "sleep"), 0o755);
  const result = spawnSync("sh", [join(dir, "check.sh")], {
    env: { ...cleanGitEnv(), PATH: `${bin}:${process.env.PATH}` },
    encoding: "utf8",
  });
  const calls = existsSync(log)
    ? readFileSync(log, "utf8").split("\n").filter(Boolean)
    : [];
  return {
    calls,
    status: result.status,
    output: `${result.stdout}${result.stderr}`,
  };
}

describe("the sign-in test user check: another run of the check", () => {
  it(
    "sends no DELETE and no create when the User and the Secret of another run already exist, and stops",
    async () => {
      const script = checkScript(await renderLocalWithFlagOn());
      const result = runCheck(script, {
        userExists: true,
        secretExists: true,
        userCreate: 201,
      });
      expect(result.status).not.toBe(0);
      expect(result.output).toMatch(/another sign-in check still holds/);
      expect(result.calls.filter((call) => call.includes("-X DELETE"))).toEqual(
        [],
      );
      expect(result.calls.filter((call) => call.includes("-X POST"))).toEqual(
        [],
      );
    },
    timeout,
  );

  it(
    "deletes only its own Secret when the User create answers 409, and never the User",
    async () => {
      const script = checkScript(await renderLocalWithFlagOn());
      const result = runCheck(script, {
        userExists: false,
        secretExists: false,
        userCreate: 409,
      });
      expect(result.status).not.toBe(0);
      expect(result.output).toMatch(/the User was not created, HTTP 409/);
      const deletes = result.calls.filter((call) => call.includes("-X DELETE"));
      expect(deletes.length).toBeGreaterThan(0);
      for (const call of deletes) {
        expect(call).toContain("/secrets/signin-test-password");
      }
      expect(deletes.some((call) => call.includes("/users/"))).toBe(false);
    },
    timeout,
  );
});
