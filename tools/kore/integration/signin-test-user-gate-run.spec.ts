import { spawnSync } from "node:child_process";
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

function cleanGitEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value !== undefined && !name.startsWith("GIT_")) {
      env[name] = value;
    }
  }
  return env;
}

const template = new URL(
  "../../../infra/charts/signin-test-user/templates/user-config.yaml",
  import.meta.url,
);

const values: Record<string, string> = {
  namespace: "kore-signin-test",
  realm: "platform",
  providerConfig: "keycloak",
  ttlSeconds: "1800",
  appUrl: "https://app.test/",
  keycloakLoginPrefix: "https://keycloak.test/realms/platform/login-actions/",
  availabilityUrl: "https://app.test/api/cockpit/availability",
  whoamiUrl: "https://app.test/api/whoami",
  flagsNamespace: "undercurrent--nonprod",
  flagsConfigMap: "undercurrent-flags",
};

function checkScript(): string {
  const text = readFileSync(template, "utf8");
  const body = text.split("  check.sh: |\n")[1]?.split("\n{{- end }}")[0] ?? "";
  const dedented = body
    .split("\n")
    .map((line) => line.replace(/^ {4}/, ""))
    .join("\n")
    .replace(
      /\{\{ required "[^"]*" \.Values\.(\w+)( \| quote)? \}\}/g,
      (_, key: string, quote: string | undefined) =>
        quote === undefined ? values[key]! : JSON.stringify(values[key]),
    )
    .replace(
      "MARK={{ .Values.signedInMarker | quote }}",
      "MARK='\"signedIn\":true'",
    )
    .replace(/\{\{ \.Values\.(\w+) \}\}/g, (_, key: string) => values[key]!);
  if (dedented.includes("{{")) {
    throw new Error(
      "the check script has a template that this spec does not fill",
    );
  }
  return dedented;
}

type FlagAnswer = "on" | "off" | "missing" | "forbidden";

interface Run {
  calls: string[];
  status: number | null;
  output: string;
  caFile: string;
}

function flagsBody(on: boolean): string {
  const inner = JSON.stringify({
    flags: { "undercurrent.signin-test-read-only": on },
  });
  return JSON.stringify({ data: { "flags.json": inner } });
}

function flagsAnswer(flags: FlagAnswer): string {
  switch (flags) {
    case "missing":
      return "    code=404; body='{}' ;;";
    case "forbidden":
      return "    code=403; body='{}' ;;";
    case "on":
    case "off":
      return `    body='${flagsBody(flags === "on")}' ;;`;
  }
}

function run(flags: FlagAnswer, options: { dropLocalCa?: boolean } = {}): Run {
  const dir = mkdtempSync(join(tmpdir(), "signin-gate-run-"));
  for (const sub of ["sa", "local-ca", "tmp", "bin"]) {
    mkdirSync(join(dir, sub));
  }
  const log = join(dir, "calls.log");
  const marker = join(dir, "user-exists");
  const tmpDir = join(dir, "tmp");
  const sa = join(dir, "sa");
  const script = checkScript()
    .replaceAll("/tmp/", `${tmpDir}/`)
    .replaceAll("/var/run/secrets/kubernetes.io/serviceaccount", sa)
    .replaceAll("/local-ca/bundle.crt", join(dir, "local-ca", "bundle.crt"))
    .replaceAll("/etc/ssl/certs/ca-certificates.crt", join(dir, "system.crt"));
  writeFileSync(join(sa, "token"), "token");
  writeFileSync(join(sa, "ca.crt"), "api");
  if (!options.dropLocalCa) {
    writeFileSync(join(dir, "local-ca", "bundle.crt"), "local");
  }
  writeFileSync(join(dir, "system.crt"), "system");
  writeFileSync(join(dir, "check.sh"), script);
  const curl = [
    "#!/bin/sh",
    `echo "$*" >> ${log}`,
    'out=""; prev=""; want=0',
    'for arg in "$@"; do',
    '  if [ "$prev" = "-o" ]; then out="$arg"; fi',
    '  if [ "$arg" = "-w" ]; then want=1; fi',
    '  prev="$arg"',
    "done",
    "code=200; body=''",
    'case "$*" in',
    `  *configmaps/${values.flagsConfigMap}*)`,
    flagsAnswer(flags),
    '  *"-X POST"*"/secrets"*) code=201 ;;',
    `  *"-X POST"*"/users"*) touch ${marker}; code=201 ;;`,
    `  *"-X DELETE"*"/users/"*) rm -f ${marker} ;;`,
    `  *"-X GET"*"/users/signin-check-proof"*)`,
    `    if [ -f ${marker} ]; then body='{"status":{"conditions":[{"type":"Ready","status":"True"}]}}'; else code=404; body='{}'; fi ;;`,
    "esac",
    'if [ -n "$out" ] && [ "$out" != /dev/null ]; then printf \'%s\' "$body" > "$out"; fi',
    'if [ "$want" = 1 ]; then printf \'%s\' "$code"; fi',
    "exit 0",
    "",
  ].join("\n");
  writeFileSync(join(dir, "bin", "curl"), curl);
  writeFileSync(join(dir, "bin", "sleep"), "#!/bin/sh\nexit 0\n");
  chmodSync(join(dir, "bin", "curl"), 0o755);
  chmodSync(join(dir, "bin", "sleep"), 0o755);
  const result = spawnSync("sh", [join(dir, "check.sh")], {
    env: {
      ...cleanGitEnv(),
      PATH: `${join(dir, "bin")}:${process.env.PATH}`,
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
    caFile: join(tmpDir, "ca.crt"),
  };
}

const writes = (calls: string[]) =>
  calls.filter((call) => /-X (POST|DELETE)/.test(call));

const flagRead = (calls: string[]) =>
  calls.findIndex((call) =>
    call.includes(
      `/namespaces/${values.flagsNamespace}/configmaps/${values.flagsConfigMap}`,
    ),
  );

describe("the sign-in test user Job with the Undercurrent flag off", () => {
  it("stops with a failure that names the flag, and makes no User and no Secret", () => {
    const result = run("off");
    expect(result.status).not.toBe(0);
    expect(result.output).toMatch(
      /undercurrent\.signin-test-read-only is not true in undercurrent--nonprod\/undercurrent-flags/,
    );
    expect(writes(result.calls)).toEqual([]);
  });
});

describe("the sign-in test user Job when the flag ConfigMap is missing", () => {
  it("stops before any write, since an unknown flag counts as off", () => {
    const result = run("missing");
    expect(result.status).not.toBe(0);
    expect(result.output).toMatch(/the flag is unknown, so no User is made/);
    expect(result.output).toMatch(/A 404 means the ConfigMap is missing/);
    expect(writes(result.calls)).toEqual([]);
  });
});

describe("the sign-in test user Job when the API refuses the flag read", () => {
  it("stops with the HTTP code it got, and makes no write", () => {
    const result = run("forbidden");
    expect(result.status).not.toBe(0);
    expect(result.output).toMatch(/the flag is unknown, so no User is made/);
    expect(result.output).toMatch(/HTTP 403/);
    expect(writes(result.calls)).toEqual([]);
  });
});

describe("the sign-in test user Job when a CA bundle is missing", () => {
  it("refuses to run before any call, rather than call without a certificate check", () => {
    const result = run("on", { dropLocalCa: true });
    expect(result.status).not.toBe(0);
    expect(result.output).toMatch(
      /the CA bundles are not readable; no check runs/,
    );
    expect(result.calls).toEqual([]);
  });
});

describe("the sign-in test user Job with the Undercurrent flag on", () => {
  it("reads the one named flag ConfigMap before it makes the password Secret or the User", () => {
    const result = run("on");
    const read = flagRead(result.calls);
    const first = result.calls.findIndex((call) => /-X POST/.test(call));
    expect(read).toBeGreaterThanOrEqual(0);
    expect(first).toBeGreaterThan(read);
    expect(
      result.calls.some(
        (call) => call.includes("-X POST") && call.includes("/users"),
      ),
    ).toBe(true);
  });

  it("passes the joined CA file to every call to the app and to Keycloak", () => {
    const result = run("on");
    const external = result.calls.filter(
      (call) => call.includes("app.test") || call.includes("keycloak.test"),
    );
    expect(external.length).toBeGreaterThan(0);
    for (const call of external) {
      expect(call).toContain(`--cacert ${result.caFile}`);
    }
  });
});
