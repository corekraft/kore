import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  jobIds,
  jobText,
  removeStepRoots,
  runStep,
  type StepRun,
} from "./app-images-workflow-support.js";

afterEach(removeStepRoots);

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const PROBE = "two-source-probe.yml";
const SECRET = "KORE_NONPROD_EXTERNAL_GATEWAY_ADDRESS";
const PUBLIC_NAME = "platform.nonprod.corekraft.ca";
const ADDRESS = "192.0.2.44";
const FIRST = "Send from the first source for the window";
const SECOND = "Send from the second source for the window";
const RECORD = "Record whether the key separated the two sources";

const workflow = (): string =>
  readFileSync(join(repo, ".github/workflows", PROBE), "utf8");

const curl = (code: string): string =>
  `echo "$*" >> "$(dirname "$0")/../curl-calls"
printf '%s' '${code}'`;

const nowSecond = (): string => String(Math.floor(Date.now() / 1000));

function sourceStep(
  name: string,
  code: string,
  address: string = ADDRESS,
): StepRun {
  return runStep(workflow(), name, {
    env: (root) => ({
      START: nowSecond(),
      WINDOW_SECONDS: "2",
      PUBLIC_NAME,
      GATEWAY_ADDRESS: address,
      GITHUB_OUTPUT: join(root, "output"),
    }),
    stubs: { curl: curl(code) },
  });
}

function record(throttled: string, probed: string): StepRun {
  return runStep(workflow(), RECORD, {
    env: (root) => ({
      THROTTLED: throttled,
      PROBED: probed,
      GITHUB_STEP_SUMMARY: join(root, "summary"),
    }),
  });
}

function outputOf(result: StepRun): string {
  const path = join(result.root, "output");
  return existsSync(path) ? readFileSync(path, "utf8") : "";
}

function outputValue(result: StepRun, key: string): string {
  const line = outputOf(result)
    .split("\n")
    .find((entry) => entry.startsWith(`${key}=`));
  if (line === undefined) {
    throw new Error(`the step wrote no output named ${key}`);
  }
  return line.slice(key.length + 1);
}

function summaryOf(result: StepRun): string {
  const path = join(result.root, "summary");
  return existsSync(path) ? readFileSync(path, "utf8") : "";
}

describe("the two-source probe is a manual job with two hosted sources that reads its address from a secret", () => {
  it("runs on workflow_dispatch only, with no token permissions in any job", () => {
    const body = workflow();
    expect(body).toMatch(/^on:\n {2}workflow_dispatch:\n/m);
    expect(body).not.toMatch(/pull_request|push:|schedule:|workflow_call/);
    expect(body).toMatch(/^permissions: \{\}$/m);
    for (const id of jobIds(body)) {
      expect(jobText(body, id)).toMatch(/^ {4}permissions: \{\}$/m);
    }
  });

  it("sends from two different hosted runner types, ubuntu-latest and ubuntu-26.04", () => {
    const body = workflow();
    expect(jobText(body, "first-source")).toMatch(
      /^ {4}runs-on: ubuntu-latest$/m,
    );
    expect(jobText(body, "second-source")).toMatch(
      /^ {4}runs-on: ubuntu-26\.04$/m,
    );
  });

  it("starts both sources at one shared time that a plan job picks", () => {
    const body = workflow();
    expect(jobText(body, "plan")).toMatch(
      /start=\$\(\( \$\(date \+%s\) \+ \d+ \)\)/,
    );
    for (const id of ["first-source", "second-source"]) {
      const job = jobText(body, id);
      expect(job).toMatch(/^ {4}needs: plan$/m);
      expect(job).toContain("START: ${{ needs.plan.outputs.start }}");
    }
  });

  it("records only after both sources have finished", () => {
    expect(jobText(workflow(), "record")).toMatch(
      /^ {4}needs: \[first-source, second-source\]$/m,
    );
  });

  it("reads the address only from the secret, in the two source jobs", () => {
    const body = workflow();
    expect(body.match(/secrets\./g)).toHaveLength(2);
    for (const id of ["first-source", "second-source"]) {
      expect(jobText(body, id)).toContain(
        `GATEWAY_ADDRESS: \${{ secrets.${SECRET} }}`,
      );
    }
  });

  it("reads nothing in the cluster", () => {
    expect(workflow()).not.toMatch(/kubectl|KUBECONFIG|helm|kube/);
  });

  it("names no address, no tailnet name and no VPS host in its text", () => {
    const body = workflow();
    expect(body).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
    expect(body).not.toMatch(/\.ts\.net|tailnet|kore-vps|kore-epyc/);
  });
});

describe("no address appears in the log or the outcome", () => {
  it("prints no address when the first source sends and names the seconds it was throttled", () => {
    const result = sourceStep(FIRST, "429");
    expect(result.stdout + result.stderr).not.toContain(ADDRESS);
    expect(outputOf(result)).not.toContain(ADDRESS);
  });

  it("prints no address when the second source sends", () => {
    const result = sourceStep(SECOND, "200");
    expect(result.stdout + result.stderr).not.toContain(ADDRESS);
    expect(outputOf(result)).not.toContain(ADDRESS);
  });

  it("prints no address when no request reaches the Gateway", () => {
    const result = sourceStep(FIRST, "000");
    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).not.toContain(ADDRESS);
  });

  it("writes the outcome without an address", () => {
    const result = record("100", "100:200");
    expect(result.stdout + result.stderr).not.toContain(ADDRESS);
    expect(summaryOf(result)).not.toContain(ADDRESS);
  });

  it("echoes no variable that holds the secret and turns no trace on", () => {
    const body = workflow();
    const printing = body
      .split("\n")
      .filter((line) => /\b(echo|printf|cat|tee)\b/.test(line));
    for (const line of printing) {
      expect(line).not.toMatch(/\$\{?GATEWAY_ADDRESS|secrets\./);
    }
    expect(body).not.toMatch(/set -x|bash -x|ACTIONS_STEP_DEBUG/);
  });
});

describe("each source sends to the public name at the secret address", () => {
  it("resolves the public name to the secret address for each request", () => {
    const result = sourceStep(FIRST, "200");
    const calls = readFileSync(join(result.root, "curl-calls"), "utf8");
    expect(calls).toContain(`${PUBLIC_NAME}:443:${ADDRESS}`);
    expect(calls).toContain(`https://${PUBLIC_NAME}/`);
  });

  it("fails naming the secret, and sends nothing, when the secret is not set", () => {
    const result = sourceStep(FIRST, "200", "");
    expect(result.status).toBe(1);
    expect(result.stdout).toContain(SECRET);
    expect(existsSync(join(result.root, "curl-calls"))).toBe(false);
  });

  it("fails naming the public name and the secret when no request reaches the Gateway", () => {
    const result = sourceStep(SECOND, "000");
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("no request reached the external Gateway");
    expect(result.stdout).toContain(SECRET);
  });
});

describe("the first source names the seconds it saw a throttle, and the second source names each request", () => {
  it("names the throttled seconds as numbers, and nothing else", () => {
    const result = sourceStep(FIRST, "429");
    expect(outputValue(result, "throttled")).toMatch(/^\d+( \d+)*$/);
  });

  it("names no seconds when the Gateway throttled nothing", () => {
    const result = sourceStep(FIRST, "200");
    expect(outputValue(result, "throttled")).toBe("");
  });

  it("names each request as a second and a code, separated by spaces", () => {
    const result = sourceStep(SECOND, "200");
    expect(outputValue(result, "probed")).toMatch(/^\d+:\d{3}( \d+:\d{3})*$/);
  });
});

describe("the record step writes one line: separated or not separated", () => {
  it("records separated when the second source is served in a second the first source was throttled", () => {
    const result = record("100 101", "100:200 102:429");
    expect(result.status).toBe(0);
    expect(summaryOf(result)).toBe("separated\n");
  });

  it("records not separated when the second source is throttled in a second the first source was throttled", () => {
    const result = record("100", "100:200 100:429");
    expect(result.status).toBe(0);
    expect(summaryOf(result)).toBe("not separated\n");
  });

  it("writes exactly one line to the outcome", () => {
    const result = record("100", "100:200");
    expect(summaryOf(result).split("\n").filter(Boolean)).toHaveLength(1);
  });

  it("records no outcome when the first source was never throttled, and names the flag to turn on", () => {
    const result = record("", "100:200");
    expect(result.status).toBe(1);
    expect(summaryOf(result)).toBe("");
    expect(result.stdout).toContain("external-gateway-limits");
  });

  it("records no outcome when no second-source request lands in a second the first source was throttled", () => {
    const result = record("100", "101:200");
    expect(result.status).toBe(1);
    expect(summaryOf(result)).toBe("");
  });

  it("ignores a second-source request that never connected", () => {
    const result = record("100", "100:000");
    expect(result.status).toBe(1);
    expect(summaryOf(result)).toBe("");
  });
});
