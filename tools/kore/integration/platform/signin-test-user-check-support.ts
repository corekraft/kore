import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanGitEnv, marker } from "./signin-test-user-support.js";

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

interface CurlOptions {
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
}

function curlStub(options: CurlOptions): string {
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

function whoamiAfterOf(stub: Stub): string {
  if (stub.secondSignIn === "succeeds") {
    return `code=200; body='{${marker}}'`;
  }
  if (stub.whoamiAfterCode === undefined) {
    return "code=200; body='{}'";
  }
  return `code=${stub.whoamiAfterCode}; body='{}'`;
}

function curlOptionsOf(
  script: string,
  stub: Stub,
  state: string,
  log: string,
): CurlOptions {
  return {
    log,
    state,
    loginAction: loginActionOf(script),
    writeCode: stub.writeCode ?? 403,
    snapshotCode: stub.snapshotCode ?? 200,
    secondPost:
      stub.secondSignIn === "redirects"
        ? "302 https://undercurrent.example/callback"
        : "200 ",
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
    whoamiAfter: whoamiAfterOf(stub),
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
  };
}

interface RunPaths {
  sa: string;
  localCa: string;
  tmp: string;
  work: string;
  bin: string;
  state: string;
  log: string;
  system: string;
}

function prepareRun(dir: string, stub: Stub): RunPaths {
  const paths: RunPaths = {
    sa: join(dir, "sa"),
    localCa: join(dir, "local-ca"),
    tmp: join(dir, "tmp"),
    work: join(dir, "work"),
    bin: join(dir, "bin"),
    state: join(dir, "state"),
    log: join(dir, "calls.log"),
    system: join(dir, "system.crt"),
  };
  for (const path of [
    paths.sa,
    paths.localCa,
    paths.tmp,
    paths.work,
    paths.bin,
    paths.state,
  ]) {
    mkdirSync(path);
  }
  writeFileSync(join(paths.sa, "token"), "token");
  writeFileSync(join(paths.sa, "ca.crt"), "api");
  writeFileSync(paths.system, "system\n");
  writeFileSync(join(paths.localCa, "bundle.crt"), "local\n");
  if (stub.existingUser === true) {
    writeFileSync(join(paths.state, "user"), "");
  }
  if (stub.existingSecret === true) {
    writeFileSync(join(paths.state, "secret"), "");
  }
  return paths;
}

function rewrittenScript(script: string, paths: RunPaths): string {
  return script
    .replaceAll("/tmp/", `${paths.tmp}/`)
    .replaceAll("/work/", `${paths.work}/`)
    .replaceAll("/var/run/secrets/kubernetes.io/serviceaccount", paths.sa)
    .replaceAll("/local-ca/bundle.crt", join(paths.localCa, "bundle.crt"))
    .replaceAll("/etc/ssl/certs/ca-certificates.crt", paths.system);
}

function runOf(result: SpawnSyncReturns<string>, log: string): Run {
  const calls = existsSync(log)
    ? readFileSync(log, "utf8").split("\n").filter(Boolean)
    : [];
  return {
    calls,
    status: result.status,
    output: `${result.stdout}${result.stderr}`,
  };
}

export function runCheck(script: string, stub: Stub = {}): Run {
  const dir = mkdtempSync(join(tmpdir(), "signin-check-run-"));
  const paths = prepareRun(dir, stub);
  writeFileSync(join(dir, "check.sh"), rewrittenScript(script, paths));
  writeFileSync(
    join(paths.bin, "curl"),
    curlStub(curlOptionsOf(script, stub, paths.state, paths.log)),
  );
  writeFileSync(join(paths.bin, "sleep"), "#!/bin/sh\nexit 0\n");
  chmodSync(join(paths.bin, "curl"), 0o755);
  chmodSync(join(paths.bin, "sleep"), 0o755);
  const result = spawnSync("sh", [join(dir, "check.sh")], {
    env: {
      ...cleanGitEnv(),
      CHECK_SNAPSHOT: stub.checkSnapshot === false ? "false" : "true",
      PATH: `${paths.bin}:${process.env.PATH}`,
    },
    encoding: "utf8",
  });
  return runOf(result, paths.log);
}
