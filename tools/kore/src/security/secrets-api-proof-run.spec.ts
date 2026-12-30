import { describe, expect, test } from "vitest";
import type { RunResult, Runner } from "../runtime/index.js";
import type { ProofFiles } from "./secrets-api-proof-cluster.live.js";
import { runSecretsApiProof } from "./secrets-api-proof-run.live.js";
import { proofPartOfKey, proofPartOfValue } from "./secrets-api-proof.js";

const root = "/work/kore";
const runId = "0123456789ab";
const bindingName = `secrets-api-proof-${runId}-openbao-review`;
const image = `kore-proof/secrets-api:${runId}`;

interface Scenario {
  namespaceExists?: boolean;
  buildFails?: boolean;
  leakValue?: boolean;
  bindingSurvivesDelete?: boolean;
}

interface Recorded {
  command: string;
  args: readonly string[];
  cwd?: string | undefined;
  input?: string | undefined;
}

interface Exchange {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | null;
}

function ok(stdout = ""): RunResult {
  return { stdout, stderr: "", code: 0 };
}

function namespaceAs(labelled: boolean): RunResult {
  const labels = labelled ? { [proofPartOfKey]: proofPartOfValue } : {};
  const metadata = { name: "secrets-api-proof", labels };
  return ok(JSON.stringify({ metadata }));
}

function notFound(what: string): RunResult {
  return {
    stdout: "",
    stderr: `Error from server (NotFound): ${what} not found`,
    code: 1,
  };
}

function answer(status: number, body: unknown): RunResult {
  return ok(JSON.stringify({ status, body: JSON.stringify(body) }));
}

function groupsOf(token: string): string[] {
  const payload = token.split(".")[1] ?? "";
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  return (claims as { groups: string[] }).groups;
}

function refusalOf(exchange: Exchange): RunResult | undefined {
  const token = (exchange.headers.Authorization ?? "").replace(/^Bearer /, "");
  if (token === "") {
    return answer(401, { error: "No bearer token." });
  }
  if (!groupsOf(token).includes("proof-writers")) {
    return answer(403, { error: "The token belongs to suborg other." });
  }
  return undefined;
}

function serverAnswer(
  exchange: Exchange,
  scenario: Scenario,
  seeded: string,
): RunResult {
  const path = new URL(exchange.url).pathname;
  if (!path.startsWith("/v1/suborgs/proof/secrets")) {
    return answer(404, {});
  }
  const refused = refusalOf(exchange);
  if (refused !== undefined) {
    return refused;
  }
  if (exchange.method === "DELETE" && path.includes("/kore-api-tokens/")) {
    return answer(400, {
      error:
        "That service name starts with kore-, which the platform reserves for API tokens.",
    });
  }
  if (exchange.method === "PUT") {
    return answer(409, {
      error:
        "The first application value of this environment waits for facts that the record does not show: `restoreDrillPassed`, `snapshotJobRan`, `offBoxCopiesConfirmed`, `listenerSpeaksTls`.",
    });
  }
  const secret = { name: "billing/api-key", versions: [1] };
  return answer(200, {
    secrets: [scenario.leakValue ? { ...secret, value: seeded } : secret],
  });
}

function runnerDouble(
  calls: Recorded[],
  kubectl: (args: readonly string[], input?: string) => RunResult,
  scenario: Scenario,
): Runner {
  return {
    async run(command, args, options) {
      calls.push({ command, args, cwd: options?.cwd, input: options?.input });
      if (command === "kubectl") {
        return kubectl(args, options?.input);
      }
      if (command === "docker" && args[0] === "build" && scenario.buildFails) {
        return { stdout: "", stderr: "the build stopped", code: 1 };
      }
      return ok();
    },
  };
}

function filesDouble(
  written: Map<string, string>,
  removedDirs: string[],
): ProofFiles {
  return {
    async write(path, text) {
      written.set(path, text);
    },
    async read() {
      return 'path "kore-suborgs/data/proof/*" {}';
    },
    async entries() {
      return [];
    },
    async removeFile() {},
    async removeDir(path) {
      removedDirs.push(path);
    },
  };
}

function bindingAnswer(
  verb: string,
  name: string,
  deleted: Set<string>,
  scenario: Scenario,
): RunResult {
  if (verb === "delete") {
    if (!scenario.bindingSurvivesDelete) {
      deleted.add(name);
    }
    return ok();
  }
  return deleted.has(name) ? notFound(`clusterrolebindings "${name}"`) : ok();
}

function clusterDouble(scenario: Scenario = {}) {
  const calls: Recorded[] = [];
  const written = new Map<string, string>();
  const removedDirs: string[] = [];
  const deleted = new Set<string>();
  const state = { namespace: scenario.namespaceExists ?? false, seeded: "" };

  function execAnswer(input: string | undefined): RunResult {
    const exchange = JSON.parse(input ?? "{}") as Exchange;
    if (exchange.url.includes("/v1/suborgs/")) {
      return serverAnswer(exchange, scenario, state.seeded);
    }
    if (exchange.url.includes("/v1/kore-suborgs/metadata/")) {
      return answer(200, { data: { current_version: 1 } });
    }
    if (exchange.url.includes("/v1/kore-suborgs/data/")) {
      const body = JSON.parse(exchange.body ?? "{}") as {
        data: { value: string };
      };
      state.seeded = body.data.value;
    }
    return ok(JSON.stringify({ status: 204, body: "" }));
  }

  function namespaceAnswer(verb: string): RunResult {
    if (verb === "get") {
      return state.namespace
        ? namespaceAs(!scenario.namespaceExists)
        : notFound(`namespaces "secrets-api-proof"`);
    }
    state.namespace = verb === "create";
    return ok();
  }

  function kubectl(args: readonly string[], input?: string): RunResult {
    const verb = args[2] ?? "";
    const resource = args[3] ?? "";
    if (args.includes("exec")) {
      return execAnswer(input);
    }
    if (args.includes("logs")) {
      return ok(
        "The secrets API listens on port 8080. The flag secrets-api is on.\n",
      );
    }
    if (resource === "namespace" || input?.includes('"kind":"Namespace"')) {
      return namespaceAnswer(verb);
    }
    if (resource === "clusterrolebinding") {
      return bindingAnswer(verb, args[4] ?? "", deleted, scenario);
    }
    return ok();
  }

  const runner = runnerDouble(calls, kubectl, scenario);
  const files = filesDouble(written, removedDirs);

  return {
    runner,
    files,
    calls,
    written,
    deleted,
    namespaceExists: () => state.namespace,
    seeded: () => state.seeded,
  };
}

function run(double: ReturnType<typeof clusterDouble>) {
  return runSecretsApiProof({
    runner: double.runner,
    root,
    files: double.files,
    report: () => {},
    runId,
  });
}

function commandsOf(double: ReturnType<typeof clusterDouble>): string[] {
  return double.calls.map((call) => [call.command, ...call.args].join(" "));
}

describe("the secrets API proof on kore-local", () => {
  test("refuses to start while a namespace of that name without the label of the proof exists, and deletes nothing", async () => {
    const double = clusterDouble({ namespaceExists: true });
    await expect(run(double)).rejects.toThrow(/already exists/);
    expect(
      commandsOf(double).filter((line) => line.includes("delete")),
    ).toEqual([]);
  });

  test("builds the server image from the repository root with its Dockerfile", async () => {
    const double = clusterDouble();
    await run(double);
    const build = double.calls.find(
      (call) => call.command === "docker" && call.args[0] === "build",
    );
    expect(build?.cwd).toBe(root);
    expect(build?.args).toContain("apps/secrets-api/Dockerfile");
  });

  test("installs the chart from its folder with the flag on as a value of this run", async () => {
    const double = clusterDouble();
    await run(double);
    const helm = double.calls.find((call) => call.command === "helm");
    expect(helm?.args).toContain(`${root}/apps/secrets-api/charts/workload`);
    const values = [...double.written.entries()].find(([path]) =>
      path.endsWith("values.json"),
    );
    expect(JSON.parse(values?.[1] ?? "{}")).toMatchObject({ flag: "on" });
  });

  test("reports every check and ok when each answer is right", async () => {
    const double = clusterDouble();
    const result = await run(double);
    expect(result.ok).toBe(true);
    expect(result.checks).toHaveLength(9);
  });
});

describe("the cleanup of the secrets API proof", () => {
  test("removes the namespace and the binding by name, and reads the binding back gone, after a failed check", async () => {
    const double = clusterDouble({ leakValue: true });
    const result = await run(double);
    expect(result.ok).toBe(false);
    const commands = commandsOf(double);
    expect(commands).toContain(
      "kubectl --context k3d-kore-local delete namespace secrets-api-proof --ignore-not-found --wait=true --timeout=300s",
    );
    expect(double.deleted.has(bindingName)).toBe(true);
    expect(commands).toContain(
      `kubectl --context k3d-kore-local get clusterrolebinding ${bindingName} -o name`,
    );
    expect(double.namespaceExists()).toBe(false);
  });

  test("names the command that deletes a cluster role binding still there after its delete, and asks for a second run", async () => {
    const double = clusterDouble({ bindingSurvivesDelete: true });
    await expect(run(double)).rejects.toThrow(
      `clusterrolebinding ${bindingName} still exists after its delete. Delete it by hand with kubectl --context k3d-kore-local delete clusterrolebinding ${bindingName}, then run the proof again.`,
    );
  });

  test("removes the image from the host and from the cluster node", async () => {
    const double = clusterDouble();
    await run(double);
    const commands = commandsOf(double);
    expect(commands).toContain(`docker image rm ${image}`);
    expect(commands).toContain(
      `docker exec k3d-kore-local-server-0 ctr --namespace k8s.io images rm docker.io/${image}`,
    );
  });

  test("stops at a failed build and deletes nothing it did not make", async () => {
    const double = clusterDouble({ buildFails: true });
    await expect(run(double)).rejects.toThrow(/docker build/);
    expect(
      commandsOf(double).filter((line) => line.includes("delete")),
    ).toEqual([]);
  });

  test("writes a results file with no made-up value in it", async () => {
    const double = clusterDouble({ leakValue: true });
    await run(double);
    const results = [...double.written.entries()].find(
      ([path]) => path.endsWith(".json") && !path.endsWith("values.json"),
    );
    expect(results?.[1]).toContain('"ok": false');
    expect(results?.[1]).not.toContain(double.seeded());
  });
});
