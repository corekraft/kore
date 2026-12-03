import assert from "node:assert/strict";
import { resolve } from "node:path";
import test from "node:test";
import { loadRepository, type Repository } from "../config/index.js";
import {
  ProcessRunner,
  liveEnvironment,
  type Runner,
} from "../runtime/index.js";
import {
  externalDnsLogProblems,
  flaggedPathFor,
  outcomeArgs,
  proofDomain,
  proofFlags,
  proofRoutes,
  proofRoutesManifest,
} from "./external-dns-proof.live.js";

const live = {
  concurrency: false,
  skip:
    process.env.KORE_RUN_LIVE !== "1"
      ? "set KORE_RUN_LIVE=1 to opt into the local external-dns proof"
      : false,
  timeout: 30 * 60 * 1000,
};

const namespace = "kore-external-dns";
const deployment = "deploy/external-dns";
const routeNamespace = "kore-system";
const proofLabel = "platform.kore.dev/proof=external-dns";
const reconcileDeadlineMs = 12 * 60 * 1000;
const pollMs = 15 * 1000;

const rfc3339 = (date: Date) => date.toISOString().replace(/\.\d{3}Z$/, "Z");
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

type Kubectl = (args: string[], input?: string) => Promise<string>;

function kubectlFor(runner: Runner, repository: Repository): Kubectl {
  return async (args, input) => {
    const result = await runner.run(
      "kubectl",
      ["--context", repository.environment.kubeContext, ...args],
      {
        cwd: repository.root,
        capture: true,
        ...(input === undefined ? {} : { input }),
      },
    );
    if (result.code !== 0) {
      throw new Error(
        `kubectl ${args.join(" ")} failed: ${result.stderr.trim()}`,
      );
    }
    return result.stdout;
  };
}

const logsSince = (kubectl: Kubectl, startedAt: string) =>
  kubectl(["logs", deployment, "-n", namespace, `--since-time=${startedAt}`]);

async function reconciledLogs(kubectl: Kubectl, startedAt: string) {
  const deadline = Date.now() + reconcileDeadlineMs;
  let logs = await logsSince(kubectl, startedAt);
  while (!logs.includes(proofRoutes.published.hostname)) {
    assert.ok(
      Date.now() < deadline,
      `external-dns logged nothing about ${proofRoutes.published.hostname} within 12 minutes of the routes going in: check that the external Gateway is up and that the copy has external-dns on`,
    );
    await sleep(pollMs);
    logs = await logsSince(kubectl, startedAt);
  }
  await sleep(pollMs);
  return logsSince(kubectl, startedAt);
}

async function recordOutcome(
  runner: Runner,
  repository: Repository,
  idea: string,
  startedAt: string,
): Promise<void> {
  const evidence = `external-dns live proof on the copy at ${repository.root}: kubectl logs of ${namespace}/external-dns since ${startedAt}`;
  const checkout = resolve(process.cwd(), "../..");
  const local = await loadRepository("local", checkout);
  const recorded = await runner.run(
    process.execPath,
    [
      resolve(checkout, "skills/bin/harness.mjs"),
      ...outcomeArgs(
        idea,
        evidence,
        repository.environment.name,
        flaggedPathFor(local.environment),
      ),
    ],
    { cwd: checkout, capture: true },
  );
  assert.equal(
    recorded.code,
    0,
    `harness outcome record refused the proof: ${recorded.stderr.trim() || recorded.stdout.trim()}`,
  );
}

test(
  "external-dns plans the published name's A and ownership TXT, plans nothing for the names outside its filter, and records the outcome",
  live,
  async () => {
    const idea = process.env["KORE_EXTERNAL_DNS_IDEA"] ?? "";
    assert.ok(
      idea.trim() !== "",
      "set KORE_EXTERNAL_DNS_IDEA to the idea that records this proof (its number or slug, from harness idea list)",
    );
    const repository = await loadRepository(liveEnvironment());
    const { environment, root } = repository;
    const missing = proofFlags.filter(
      (flag) => environment.features?.[flag] !== true,
    );
    assert.deepEqual(
      missing,
      [],
      `the copy at ${root} does not turn on ${missing.join(", ")}: make it with npm run external-dns:proof-root -- <new directory>, converge that copy with KORE_ROOT set to it, then run this test with the same KORE_ROOT`,
    );
    assert.equal(
      environment.platform.domain,
      proofDomain,
      `the copy at ${root} names ${environment.platform.domain}, not ${proofDomain}: the proof names sit under ${proofDomain}`,
    );

    const runner = new ProcessRunner();
    const kubectl = kubectlFor(runner, repository);
    await kubectl([
      "wait",
      "--for=condition=available",
      deployment,
      "-n",
      namespace,
      "--timeout=180s",
    ]);
    const startedAt = rfc3339(new Date());
    try {
      await kubectl(["apply", "-f", "-"], proofRoutesManifest());
      const problems = externalDnsLogProblems(
        await reconciledLogs(kubectl, startedAt),
      );
      assert.deepEqual(
        problems,
        [],
        `external-dns's log does not show the proof:\n${problems.join("\n")}`,
      );
      await recordOutcome(runner, repository, idea, startedAt);
    } finally {
      await kubectl([
        "delete",
        "httproute",
        "-n",
        routeNamespace,
        "-l",
        proofLabel,
        "--ignore-not-found",
      ]).catch((error: unknown) => {
        console.error(
          `the proof's routes were not removed: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
    }
  },
);
