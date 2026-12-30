import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { ProofCalls } from "./openbao-local-login-calls.js";
import { nodeFiles, runLocalLoginProof } from "./openbao-local-login-live.js";
import { restartOpenBao } from "./openbao-local-login-restart.js";
import { chainLogin } from "./openbao-local-chain-login.js";
import {
  forwardedAddress,
  writeMadeUpStep,
} from "./openbao-local-chain-made-up.js";
import {
  applyCredentialStack,
  applyMadeUpRole,
  applySecretsApi,
  applyVault,
} from "./openbao-local-chain-stacks.js";
import type { ChainDeps } from "./openbao-local-chain-actions.js";

export interface WireOptions {
  repository: Repository;
  runner: Runner;
  root: string;
  stateRoot: string;
  print: (line: string) => void;
}

export async function realCurrentContext(runner: Runner): Promise<string> {
  const context = await new ProofCalls(runner).call(
    "config current-context",
    "kubectl",
    ["config", "current-context"],
  );
  return context.trim();
}

export function realChainDeps(options: WireOptions): ChainDeps {
  const calls = new ProofCalls(options.runner);
  const login = chainLogin(options.repository, options.runner);
  const stackDeps = () => ({
    runner: options.runner,
    calls,
    root: options.root,
    stateRoot: options.stateRoot,
    files: nodeFiles,
    print: options.print,
  });
  return {
    installAndLogin: async () => {
      const outcome = await runLocalLoginProof({
        apply: true,
        print: options.print,
        stopAfterLogin: true,
      });
      if (outcome !== "logged-in") {
        throw new Error(
          `The first login stopped with the outcome ${outcome}, not logged-in. Nothing else is run. Read the proof lines above, then start the chain again.`,
        );
      }
    },
    open: login.open,
    pause: login.pause,
    close: login.close,
    applyVault: (expectedName) => applyVault(stackDeps(), expectedName),
    applyCredential: () => applyCredentialStack(stackDeps()),
    applyMadeUp: () => applyMadeUpRole(stackDeps()),
    writeMadeUp: () =>
      writeMadeUpStep({
        calls,
        withAddress: forwardedAddress(options.runner),
        print: options.print,
      }),
    applySecretsApi: () => applySecretsApi(stackDeps(), options.repository),
    restart: async () => ({
      result: "restarted",
      message: await restartOpenBao(
        calls,
        (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      ),
    }),
  };
}
