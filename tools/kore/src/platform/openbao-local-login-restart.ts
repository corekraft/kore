import type { ProofCalls } from "./openbao-local-login-calls.js";
import {
  proofNamespace,
  proofPod,
  proofService,
  restartChecks,
  restartGapMs,
  sealSecret,
  serverEnv,
} from "./openbao-local-login-names.js";
import { isUnsealed } from "./openbao-local-login-parse.js";

export async function restartOpenBao(
  calls: ProofCalls,
  sleep: (ms: number) => Promise<void>,
): Promise<string> {
  await calls.kubectl("delete pod", [
    "delete",
    "pod",
    proofPod,
    "--namespace",
    proofNamespace,
    "--wait=true",
  ]);
  await calls.kubectl("rollout status", [
    "rollout",
    "status",
    `statefulset/${proofService}`,
    "--namespace",
    proofNamespace,
    "--timeout=10m",
  ]);
  const checks = await untilOpen(calls, sleep);
  const phase = (
    await calls.kubectl("get pvc", [
      "get",
      "pvc",
      `data-${proofPod}`,
      "--namespace",
      proofNamespace,
      "--output",
      "jsonpath={.status.phase}",
    ])
  ).trim();
  const entries = Number(
    (await calls.podText("ls -A /openbao/data | wc -l")).trim(),
  );
  if (phase !== "Bound" || entries < 1) {
    throw new Error(
      `the storage did not keep its data: the volume is ${phase} and holds ${entries} entries`,
    );
  }
  return `pod deleted; opened again by itself after ${checks} checks; storage holds ${entries} entries`;
}

async function untilOpen(
  calls: ProofCalls,
  sleep: (ms: number) => Promise<void>,
): Promise<number> {
  for (let check = 1; check <= restartChecks; check += 1) {
    const result = await calls.podRun(`${serverEnv()} bao status -format=json`);
    if (isUnsealed(result.stdout)) {
      return check;
    }
    if (check < restartChecks) {
      await sleep(restartGapMs);
    }
  }
  throw new Error(
    `the server stayed sealed after its pod was deleted, for ${restartChecks} checks. Check that the Secret ${sealSecret} in namespace ${proofNamespace} still holds the static seal key, then read the pod log`,
  );
}
