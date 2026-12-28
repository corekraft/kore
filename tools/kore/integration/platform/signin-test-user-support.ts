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
import { parseAllDocuments } from "yaml";
import { loadRepository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";
import { cleanGitEnv } from "../ticket-result/git-env-support.js";

export const component = "kore-signin-test-user";
export const flag = "signin-test-user-proof";
export const marker = '"signedIn":true';
export const timeout = 120_000;

export type Doc = Record<string, any>;

const renders = new Map<string, Promise<string>>();

export function renderSignin(overrides: string[] = []): Promise<string> {
  const key = overrides.join(" ");
  const cached = renders.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const rendered = renderWith(overrides);
  renders.set(key, rendered);
  return rendered;
}

export async function renderRefusal(overrides: string[]): Promise<string> {
  try {
    await renderWith(overrides);
  } catch (error) {
    return String((error as { stderr?: unknown }).stderr ?? error);
  }
  throw new Error(
    `the chart rendered with ${overrides.join(" ")}, but a refusal was expected`,
  );
}

async function renderWith(overrides: string[]): Promise<string> {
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
    [
      ...withAbsoluteChart(
        repository,
        found,
        helmTemplateArgs(repository, found),
      ),
      ...overrides,
    ],
    { cwd: repository.root, encoding: "utf8" },
  );
}

export function documentsOf(rendered: string): Doc[] {
  return parseAllDocuments(rendered)
    .map((document) => document.toJS())
    .filter(
      (document): document is Doc =>
        typeof document === "object" && document !== null,
    );
}

export function documentOf(rendered: string, kind: string, name: string): Doc {
  const found = documentsOf(rendered).filter(
    (document) => document.kind === kind && document.metadata?.name === name,
  );
  const [only] = found;
  if (found.length !== 1 || only === undefined) {
    throw new Error(
      `expected one ${kind} named ${name} in the rendered chart, found ${found.length}: the flag must be on for this spec`,
    );
  }
  return only;
}

export function documentsOfKind(rendered: string, kind: string): Doc[] {
  return documentsOf(rendered).filter((document) => document.kind === kind);
}

export function checkScriptOf(rendered: string): string {
  const script = documentOf(rendered, "ConfigMap", "signin-check-user").data?.[
    "check.sh"
  ];
  if (typeof script !== "string") {
    throw new Error(
      "the rendered ConfigMap signin-check-user has no check.sh: the flag must be on for this spec",
    );
  }
  return script;
}

export function waveOf(document: Doc): number {
  return Number(
    document.metadata?.annotations?.["argocd.argoproj.io/sync-wave"],
  );
}

export interface Stub {
  existingUser?: boolean;
  existingSecret?: boolean;
  userCreate?: number;
  writeCode?: number;
  snapshotCode?: number;
  checkSnapshot?: boolean;
  userReadCode?: string;
  userReadAfterCreate?: string;
  userReadAfterDelete?: string;
  secretReadCode?: string;
  loginPageCode?: string;
  callbackCode?: string;
  whoamiBeforeCode?: string;
  whoamiAfterCode?: string;
  secondSignIn?: "refused" | "redirects" | "succeeds";
  availabilityCode?: string;
  userDeleteCode?: string;
  secretDeleteCode?: string;
}

export interface Run {
  calls: string[];
  status: number | null;
  output: string;
}

function loginActionOf(script: string): string {
  const login = /LOGIN="([^"]+)"/.exec(script)?.[1];
  if (login === undefined) {
    throw new Error("the check script has no LOGIN prefix line to stub");
  }
  return login;
}

function curlStub(options: {
  log: string;
  state: string;
  loginAction: string;
  writeCode: number;
  snapshotCode: number;
  secondPost: string;
  userCreate: string;
  userRead: string;
  secretRead: string;
  loginPage: string;
  callback: string;
  whoamiBefore: string;
  whoamiAfter: string;
  availability: string;
  userDelete: string;
  secretDelete: string;
}): string {
  return [
    "#!/bin/sh",
    `st="${options.state}"`,
    `log="${options.log}"`,
    'out=""; prev=""; want=0',
    'for arg in "$@"; do',
    '  case "$prev" in -o) out="$arg" ;; esac',
    '  if [ "$arg" = "-w" ]; then want=1; fi',
    '  prev="$arg"',
    "done",
    'echo "$*" >> "$log"',
    "code=200; body=''",
    'case "$*" in',
    "  *redirect_url*)",
    `    if [ -f "$st/first" ]; then : > "$st/second"; printf '${options.secondPost}'; else : > "$st/first"; printf '302 https://undercurrent.example/callback'; fi`,
    "    exit 0 ;;",
    "  */api/whoami*)",
    `    if [ -f "$st/second" ]; then ${options.whoamiAfter}; elif [ -f "$st/first" ]; then ${options.whoamiBefore}; else code=200; body='{}'; fi ;;`,
    "  *kubernetes.default.svc*)",
    '    case "$*" in',
    `      *"-X DELETE"*"/users/"*) ${options.userDelete} ;;`,
    `      *"-X DELETE"*"/secrets/"*) ${options.secretDelete} ;;`,
    `      *"-X POST"*"/users"*) ${options.userCreate} ;;`,
    '      *"-X POST"*"/secrets"*) if [ -f "$st/secret" ]; then code=409; else : > "$st/secret"; code=201; fi ;;',
    `      */users/signin-check-proof*) ${options.userRead} ;;`,
    `      */secrets/signin-test-password*) ${options.secretRead} ;;`,
    "      *) code=404 ;;",
    "    esac ;;",
    "  *login.html*)",
    `    code=${options.loginPage}; body='<form action="${options.loginAction}abc">' ;;`,
    `  *undercurrent.example/callback*) code=${options.callback} ;;`,
    `  */api/tiles*) code=${options.writeCode} ;;`,
    `  */api/cockpit/snapshot*) code=${options.snapshotCode}; body='{"lanes":[]}' ;;`,
    `  */api/cockpit/availability*) code=${options.availability} ;;`,
    "  *) code=200 ;;",
    "esac",
    'if [ -n "$out" ] && [ "$out" != /dev/null ]; then printf \'%s\' "$body" > "$out"; fi',
    'if [ "$want" = 1 ]; then printf \'%s\' "$code"; fi',
    'if [ -z "$out" ] && [ "$want" = 0 ]; then printf \'%s\' "$body"; fi',
    "exit 0",
    "",
  ].join("\n");
}

export function sweepScriptOf(rendered: string): string {
  const script = documentOf(rendered, "ConfigMap", "signin-sweep").data?.[
    "sweep.sh"
  ];
  if (typeof script !== "string") {
    throw new Error(
      "the rendered ConfigMap signin-sweep has no sweep.sh: the flag must be on for this spec",
    );
  }
  return script;
}

export interface SweepStub {
  userDeleteRc?: number;
  secretDeleteRc?: number;
  noUsers?: boolean;
}

export interface SweepRun {
  calls: string[];
  status: number | null;
  output: string;
}

export function runSweep(script: string, stub: SweepStub = {}): SweepRun {
  const dir = mkdtempSync(join(tmpdir(), "signin-sweep-run-"));
  const bin = join(dir, "bin");
  mkdirSync(bin);
  const log = join(dir, "calls.log");
  const listing = stub.noUsers
    ? ":"
    : "printf '%s\\n' 'signin-check-proof|2000-01-01T00:00:00Z'";
  writeFileSync(
    join(bin, "kubectl"),
    [
      "#!/bin/sh",
      `echo "$*" >> "${log}"`,
      'case "$*" in',
      `  *"get users"*) ${listing} ;;`,
      `  *"delete users"*) exit ${stub.userDeleteRc ?? 0} ;;`,
      `  *"delete secret"*) exit ${stub.secretDeleteRc ?? 0} ;;`,
      "esac",
      "exit 0",
      "",
    ].join("\n"),
  );
  writeFileSync(join(dir, "sweep.sh"), script);
  chmodSync(join(bin, "kubectl"), 0o755);
  const result = spawnSync("sh", [join(dir, "sweep.sh")], {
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

function userReadOf(stub: Stub): string {
  if (stub.userReadCode !== undefined) {
    return `code=${stub.userReadCode}; body='{}'`;
  }
  const afterCreate =
    stub.userReadAfterCreate === undefined
      ? `body='{"type":"Ready","status":"True"}'`
      : `code=${stub.userReadAfterCreate}; body='{}'`;
  const afterDelete = `code=${stub.userReadAfterDelete ?? "404"}; body='{}'`;
  return `if [ -f "$st/deleted" ]; then ${afterDelete}; elif [ -f "$st/user" ]; then ${afterCreate}; else code=404; body='{}'; fi`;
}

export function runCheck(script: string, stub: Stub = {}): Run {
  const dir = mkdtempSync(join(tmpdir(), "signin-check-run-"));
  const sa = join(dir, "sa");
  const localCa = join(dir, "local-ca");
  const tmp = join(dir, "tmp");
  const work = join(dir, "work");
  const bin = join(dir, "bin");
  const state = join(dir, "state");
  for (const path of [sa, localCa, tmp, work, bin, state]) {
    mkdirSync(path);
  }
  const log = join(dir, "calls.log");
  const system = join(dir, "system.crt");
  writeFileSync(join(sa, "token"), "token");
  writeFileSync(join(sa, "ca.crt"), "api");
  writeFileSync(system, "system\n");
  writeFileSync(join(localCa, "bundle.crt"), "local\n");
  if (stub.existingUser === true) {
    writeFileSync(join(state, "user"), "");
  }
  if (stub.existingSecret === true) {
    writeFileSync(join(state, "secret"), "");
  }
  const rewritten = script
    .replaceAll("/tmp/", `${tmp}/`)
    .replaceAll("/work/", `${work}/`)
    .replaceAll("/var/run/secrets/kubernetes.io/serviceaccount", sa)
    .replaceAll("/local-ca/bundle.crt", join(localCa, "bundle.crt"))
    .replaceAll("/etc/ssl/certs/ca-certificates.crt", system);
  writeFileSync(join(dir, "check.sh"), rewritten);
  writeFileSync(
    join(bin, "curl"),
    curlStub({
      log,
      state,
      loginAction: loginActionOf(script),
      writeCode: stub.writeCode ?? 403,
      snapshotCode: stub.snapshotCode ?? 200,
      userCreate:
        stub.userCreate === undefined
          ? 'if [ -f "$st/user" ]; then code=409; else : > "$st/user"; code=201; fi'
          : `code=${stub.userCreate}`,
      userRead: userReadOf(stub),
      loginPage: stub.loginPageCode ?? "200",
      callback: stub.callbackCode ?? "200",
      whoamiBefore:
        stub.whoamiBeforeCode === undefined
          ? `code=200; body='{${marker}}'`
          : `code=${stub.whoamiBeforeCode}; body='{}'`,
      whoamiAfter:
        stub.secondSignIn === "succeeds"
          ? `code=200; body='{${marker}}'`
          : stub.whoamiAfterCode === undefined
            ? "code=200; body='{}'"
            : `code=${stub.whoamiAfterCode}; body='{}'`,
      secondPost: stub.secondSignIn === "redirects" ? "302 https://undercurrent.example/callback" : "200 ",
      availability: stub.availabilityCode ?? "200",
      userDelete:
        stub.userDeleteCode === undefined
          ? ': > "$st/deleted"; rm -f "$st/user"; code=200'
          : `code=${stub.userDeleteCode}`,
      secretDelete:
        stub.secretDeleteCode === undefined
          ? 'rm -f "$st/secret"; code=200'
          : `code=${stub.secretDeleteCode}`,
      secretRead:
        stub.secretReadCode === undefined
          ? 'if [ -f "$st/secret" ]; then code=200; else code=404; fi'
          : `code=${stub.secretReadCode}`,
    }),
  );
  writeFileSync(join(bin, "sleep"), "#!/bin/sh\nexit 0\n");
  chmodSync(join(bin, "curl"), 0o755);
  chmodSync(join(bin, "sleep"), 0o755);
  const result = spawnSync("sh", [join(dir, "check.sh")], {
    env: {
      ...cleanGitEnv(),
      CHECK_SNAPSHOT: stub.checkSnapshot === false ? "false" : "true",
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
