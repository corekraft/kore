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
import { cleanGitEnv } from "../ticket-result/git-env-support.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";

const component = "kore-signin-test-user";
const flag = "signin-test-user-proof";
const externalHosts = [
  "undercurrent.canary.kore.internal",
  "keycloak.platform.kore.internal",
];
const timeout = 120_000;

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

function curlStub(log: string, marker: string, deleted: string): string {
  return [
    "#!/bin/sh",
    'ca=""; out=""; want=0; prev=""',
    'for arg in "$@"; do',
    '  case "$prev" in --cacert) ca="$arg" ;; -o) out="$arg" ;; esac',
    '  if [ "$arg" = "-w" ]; then want=1; fi',
    '  prev="$arg"',
    "done",
    'ca_text=""',
    'if [ -n "$ca" ] && [ -f "$ca" ]; then ca_text=$(tr "\\n" " " < "$ca"); fi',
    `echo "$* CA-FILE-TEXT: $ca_text" >> ${log}`,
    "code=200; body=''",
    'case "$*" in',
    "  *kubernetes.default.svc*)",
    '    case "$*" in',
    `      *"-X POST"*"/users"*) touch ${marker}; code=201 ;;`,
    '      *"-X POST"*"/secrets"*) code=201 ;;',
    `      *"-X DELETE"*"/users/"*) rm -f ${marker}; touch ${deleted} ;;`,
    `      *"/users/signin-check-proof"*) if [ -f ${marker} ]; then body='{"type":"Ready","status":"True"}'; else code=404; body='{}'; fi ;;`,
    "      *) code=404; body='{}' ;;",
    "    esac ;;",
    "  *keycloak.platform.kore.internal*) body='' ;;",
    "  *undercurrent.canary.kore.internal*)",
    '    case "$*" in',
    `      *"/api/whoami"*) if [ -f ${deleted} ]; then body='{"signedIn":false}'; else body='{"signedIn":true}'; fi ;;`,
    "      *\"/api/\"*) body='' ;;",
    `      *) body='<form action="https://keycloak.platform.kore.internal/realms/platform/login-actions/session">' ;;`,
    "    esac ;;",
    "esac",
    'if [ -n "$out" ] && [ "$out" != /dev/null ]; then printf \'%s\' "$body" > "$out"; fi',
    'if [ "$want" = 1 ]; then',
    '  case "$*" in',
    `    *redirect_url*) if [ -f ${deleted} ]; then printf '%s' "200 "; else printf '%s' "302 https://undercurrent.canary.kore.internal/cb"; fi ;;`,
    "    *) printf '%s' \"$code\" ;;",
    "  esac",
    "fi",
    "exit 0",
    "",
  ].join("\n");
}

interface Run {
  calls: string[];
  status: number | null;
  output: string;
}

function runCheck(script: string, options: { dropLocalCa: boolean }): Run {
  const dir = mkdtempSync(join(tmpdir(), "signin-ca-join-"));
  const sa = join(dir, "sa");
  const localCa = join(dir, "local-ca");
  const tmp = join(dir, "tmp");
  const bin = join(dir, "bin");
  for (const path of [sa, localCa, tmp, bin]) {
    mkdirSync(path);
  }
  const log = join(dir, "calls.log");
  const marker = join(dir, "user-exists");
  const deleted = join(dir, "user-deleted");
  const system = join(dir, "system.crt");
  writeFileSync(join(sa, "token"), "token");
  writeFileSync(join(sa, "ca.crt"), "api");
  writeFileSync(system, "system\n");
  if (!options.dropLocalCa) {
    writeFileSync(join(localCa, "bundle.crt"), "local\n");
  }
  const rewritten = script
    .replaceAll("/tmp/", `${tmp}/`)
    .replaceAll("/var/run/secrets/kubernetes.io/serviceaccount", sa)
    .replaceAll("/local-ca/bundle.crt", join(localCa, "bundle.crt"))
    .replaceAll("/etc/ssl/certs/ca-certificates.crt", system);
  writeFileSync(join(dir, "check.sh"), rewritten);
  writeFileSync(join(bin, "curl"), curlStub(log, marker, deleted));
  writeFileSync(join(bin, "sleep"), "#!/bin/sh\nexit 0\n");
  chmodSync(join(bin, "curl"), 0o755);
  chmodSync(join(bin, "sleep"), 0o755);
  const result = spawnSync("sh", [join(dir, "check.sh")], {
    env: {
      ...cleanGitEnv(),
      CHECK_SNAPSHOT: "true",
      PATH: `${bin}:${process.env.PATH}`,
    },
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

describe("the sign-in test user check trusts the joined CA bundle", () => {
  it(
    "gives every app and Keycloak call the joined file, which holds the system bundle and the local bundle",
    async () => {
      const script = checkScript(await renderLocalWithFlagOn());
      const result = runCheck(script, { dropLocalCa: false });
      const external = result.calls.filter((call) =>
        externalHosts.some((host) => call.includes(host)),
      );
      expect(
        external.some((call) =>
          call.includes("keycloak.platform.kore.internal"),
        ),
      ).toBe(true);
      for (const call of external) {
        expect(call).toMatch(/--cacert \S+/);
        expect(call).toMatch(/CA-FILE-TEXT: system local /);
        expect(call).not.toMatch(/ (-k|--insecure) /);
      }
      expect(result.status).toBe(0);
      expect(result.output).toContain(
        "second sign-in: the login page refused the deleted user, and no session exists",
      );
      expect(" curl -k https://x ").toMatch(/ (-k|--insecure) /);
    },
    timeout,
  );

  it(
    "keeps the cluster CA on the kube API calls, not the joined file",
    async () => {
      const script = checkScript(await renderLocalWithFlagOn());
      const result = runCheck(script, { dropLocalCa: false });
      const kube = result.calls.filter((call) =>
        call.includes("kubernetes.default.svc"),
      );
      expect(kube.length).toBeGreaterThan(0);
      for (const call of kube) {
        expect(call).toMatch(/CA-FILE-TEXT: api/);
      }
    },
    timeout,
  );

  it(
    "makes no call when the local bundle is missing: the join fails and the check exits first",
    async () => {
      const script = checkScript(await renderLocalWithFlagOn());
      const result = runCheck(script, { dropLocalCa: true });
      expect(result.status).not.toBe(0);
      expect(result.output).toMatch(
        /the CA bundles are not readable; no check runs/,
      );
      expect(result.calls).toEqual([]);
    },
    timeout,
  );
});
