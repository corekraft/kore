import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  removeStepRoots,
  runStep,
  type StepRun,
} from "./app-images-workflow-support.js";

afterEach(removeStepRoots);

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const workflows = (file: string): string =>
  readFileSync(join(repo, ".github/workflows", file), "utf8");

const OUTSIDE = "outside-check.yml";
const PROBE = "Probe each port on the public address from outside";
const SECRET = "KORE_VPS_PUBLIC_ADDRESS";
const ADDRESS = "192.0.2.44";
const PORTS = "31999 30443";

const nc = (
  answering: string,
): string => `echo "$*" >> "$(dirname "$0")/../nc-calls"
port="\${@: -1}"
case " ${answering} " in
  *" $port "*) exit 0 ;;
esac
exit 1`;

function probe(env: Record<string, string>, answering = ""): StepRun {
  return runStep(workflows(OUTSIDE), PROBE, {
    env: () => env,
    stubs: { nc: nc(answering), timeout: `shift; exec "$@"` },
  });
}

function ncCalls(result: StepRun): string[] {
  return readFileSync(join(result.root, "nc-calls"), "utf8")
    .trimEnd()
    .split("\n");
}

describe("the outside check is a manual job that reads its address from a secret", () => {
  it("runs on workflow_dispatch only, on a hosted Linux runner, with no token permissions", () => {
    const body = workflows(OUTSIDE);
    expect(body).toMatch(/^on:\n {2}workflow_dispatch:\n/m);
    expect(body).not.toMatch(/pull_request|push:|schedule:|workflow_call/);
    expect(body).toMatch(/^ {4}runs-on: ubuntu-latest$/m);
    expect(body).toMatch(/^permissions: \{\}$/m);
  });

  it("takes the ports as a dispatch input defaulting to 31999 and 30443, and no address input", () => {
    const body = workflows(OUTSIDE);
    expect(body).toMatch(/^ {6}ports:$/m);
    expect(body).toContain('default: "31999 30443"');
    expect(body).not.toMatch(/^ {6}(address|host|ip|target):$/m);
    expect(body).not.toMatch(/inputs\.(address|host|ip|target)/);
  });

  it("reads the address only from the Actions secret, in the step env", () => {
    const body = workflows(OUTSIDE);
    expect(body.match(/secrets\./g)).toHaveLength(1);
    expect(body).toContain(`PUBLIC_ADDRESS: \${{ secrets.${SECRET} }}`);
  });

  it("names no address and no tailnet or host name in its text", () => {
    const body = workflows(OUTSIDE);
    expect(body).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
    expect(body).not.toMatch(/\.ts\.net|tailnet|kore-vps/);
  });

  it("is not part of the live or nightly workflows, and they do not name the secret or the ports", () => {
    for (const file of ["live.yml", "nightly.yml"]) {
      const other = workflows(file);
      expect(other).not.toContain(SECRET);
      expect(other).not.toContain("31999");
      expect(other).not.toContain(OUTSIDE);
    }
  });
});

describe("the outside check prints only the port and pass or fail", () => {
  const env = { PUBLIC_ADDRESS: ADDRESS, PORTS };

  it("passes and prints one pass line per port when no port answers from outside", () => {
    const result = probe(env);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      "port 31999: pass, it does not answer from outside\nport 30443: pass, it does not answer from outside\n",
    );
  });

  it("fails the job when a port answers, and names only that port", () => {
    const result = probe(env, "31999");
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("port 31999: fail");
    expect(result.stdout).toContain("port 30443: pass");
  });

  it("never prints the address, on pass or on fail", () => {
    for (const result of [probe(env), probe(env, "30443")]) {
      expect(result.stdout).not.toContain(ADDRESS);
      expect(result.stderr).not.toContain(ADDRESS);
    }
  });

  it("probes each port named in the input, against the secret address", () => {
    const result = probe(env);
    expect(ncCalls(result)).toEqual([
      `-z -w 5 ${ADDRESS} 31999`,
      `-z -w 5 ${ADDRESS} 30443`,
    ]);
  });

  it("fails without printing a value when the secret is not set", () => {
    const result = probe({ PUBLIC_ADDRESS: "", PORTS });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain(SECRET);
    expect(result.stdout).not.toContain(ADDRESS);
  });
});

describe("no step echoes the secret", () => {
  it("prints the value of no variable that holds it, and turns no trace on", () => {
    const body = workflows(OUTSIDE);
    const printing = body
      .split("\n")
      .filter((line) => /\b(echo|printf|cat|tee)\b/.test(line));
    for (const line of printing) {
      expect(line).not.toMatch(/\$\{?PUBLIC_ADDRESS|secrets\./);
    }
    expect(body).not.toMatch(/set -x|bash -x|ACTIONS_STEP_DEBUG/);
  });
});
