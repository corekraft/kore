import { describe, expect, test } from "vitest";
import type { RunResult, Runner } from "../runtime/index.js";
import { ProofCluster } from "./secrets-api-proof-cluster.live.js";
import {
  waitForOpenBao,
  type WaitClock,
} from "./secrets-api-proof-wait.live.js";
import {
  namespaceStays,
  proofNamespace,
  proofNames,
} from "./secrets-api-proof.js";

const names = proofNames("0123456789ab");
const serviceHealth = `${names.openBaoAddress}/v1/sys/health`;
const podBase = "http://10.42.0.9:8200";
const timeoutText = "TimeoutError: The operation was aborted due to timeout";
const endpointsStep =
  "kubectl --context k3d-kore-local -n secrets-api-proof get endpoints openbao";
const logsStep =
  "kubectl --context k3d-kore-local -n secrets-api-proof logs deployment/openbao";

class FakeClock implements WaitClock {
  private elapsed = 0;

  now(): number {
    return this.elapsed;
  }

  async sleep(ms: number): Promise<void> {
    this.advance(ms);
  }

  advance(ms: number): void {
    this.elapsed += ms;
  }
}

interface FakeOpenBao {
  serviceAnswersOnTry?: number;
  podAnswers: boolean;
}

interface Probe {
  url: string;
  timeoutMs: number;
}

function ok(stdout: string): RunResult {
  return { stdout, stderr: "", code: 0 };
}

function reply(status: number, body: string): RunResult {
  return ok(JSON.stringify({ status, body }));
}

function fakeCluster(clock: FakeClock, bao: FakeOpenBao) {
  const probes: Probe[] = [];
  let serviceTries = 0;
  const runner: Runner = {
    async run(_command, args, options) {
      if (args.includes("get")) {
        return ok("10.42.0.9");
      }
      const probe = JSON.parse(options?.input ?? "{}") as Probe;
      probes.push(probe);
      if (probe.url.startsWith(podBase)) {
        return bao.podAnswers ? reply(200, "{}") : reply(0, timeoutText);
      }
      serviceTries += 1;
      if (serviceTries === bao.serviceAnswersOnTry) {
        return reply(200, "{}");
      }
      clock.advance(probe.timeoutMs);
      return reply(0, timeoutText);
    },
  };
  return { cluster: new ProofCluster(runner), probes };
}

function waitWith(bao: FakeOpenBao) {
  const clock = new FakeClock();
  const fake = fakeCluster(clock, bao);
  const lines: string[] = [];
  const outcome = waitForOpenBao(
    fake.cluster,
    names,
    (line) => lines.push(line),
    clock,
  );
  return { clock, probes: fake.probes, lines, outcome };
}

function serviceProbes(probes: readonly Probe[]): Probe[] {
  return probes.filter((probe) => probe.url.startsWith(names.openBaoAddress));
}

async function messageOf(outcome: Promise<void>): Promise<string> {
  try {
    await outcome;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("The wait answered, but the test expected it to give up.");
}

describe("the live proof waits until its client reaches OpenBao", () => {
  test("ends the wait at the first try, with one health read and no write, when the Service address answers", async () => {
    const wait = waitWith({ serviceAnswersOnTry: 1, podAnswers: false });
    await wait.outcome;
    expect(wait.probes).toEqual([{ url: serviceHealth, timeoutMs: 2000 }]);
    expect(wait.lines).toEqual([
      `try 1: the Service address ${names.openBaoAddress} answered with status 200.`,
      "OpenBao answered the health read through the Service address after 1 try in 0.0 seconds.",
    ]);
  });

  test("keeps a two-second timeout and a one-second pause for each try until the third try answers", async () => {
    const wait = waitWith({ serviceAnswersOnTry: 3, podAnswers: false });
    await wait.outcome;
    expect(serviceProbes(wait.probes)).toEqual([
      { url: serviceHealth, timeoutMs: 2000 },
      { url: serviceHealth, timeoutMs: 2000 },
      { url: serviceHealth, timeoutMs: 2000 },
    ]);
    expect(wait.clock.now()).toBe(6000);
    expect(wait.lines[wait.lines.length - 1]).toBe(
      "OpenBao answered the health read through the Service address after 3 tries in 6.0 seconds.",
    );
  });

  test("gives up after 60 seconds when the Service address never answers, and names the pod address that answers and the next step", async () => {
    const wait = waitWith({ podAnswers: true });
    const message = await messageOf(wait.outcome);
    const summary =
      "OpenBao did not answer the health read through the Service address after 20 tries in 60.0 seconds.";
    expect(serviceProbes(wait.probes)).toHaveLength(20);
    expect(wait.clock.now()).toBe(60000);
    expect(wait.lines[0]).toBe(
      `try 1: the Service address ${names.openBaoAddress} did not answer (${timeoutText}). The pod address ${podBase} answered with status 200.`,
    );
    expect(wait.lines[wait.lines.length - 1]).toBe(summary);
    expect(message).toBe(
      `${summary} Check the Service with ${endpointsStep}. ${namespaceStays(proofNamespace)}`,
    );
    expect(message).not.toMatch(/run the proof again/i);
  });

  test("names the OpenBao logs as the next step when the pod address does not answer either", async () => {
    const wait = waitWith({ podAnswers: false });
    const message = await messageOf(wait.outcome);
    expect(message).toContain(
      `Check its logs with ${logsStep}. ${namespaceStays(proofNamespace)}`,
    );
    expect(message).not.toMatch(/run the proof again/i);
  });
});
