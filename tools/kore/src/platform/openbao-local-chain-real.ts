import type { Runner } from "../runtime/index.js";
import { ProofCalls } from "./openbao-local-login-calls.js";
import { nodeFiles } from "./openbao-local-login-live.js";
import { probeOfCalls } from "./openbao-local-chain-namespaces.js";
import { kubeWayBackPort } from "./openbao-local-chain-way-back.js";
import { readChainRecord } from "./openbao-local-chain-record.js";
import type { WayBackSetup } from "./openbao-local-chain-command.js";

export function realNamespaces(runner: Runner) {
  return probeOfCalls(new ProofCalls(runner));
}

export function realWayBack(runner: Runner, stateRoot: string): WayBackSetup {
  return {
    port: kubeWayBackPort(new ProofCalls(runner)),
    record: () => readChainRecord(stateRoot, nodeFiles),
  };
}
