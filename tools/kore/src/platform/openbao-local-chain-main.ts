import { findRoot, loadRepository } from "../config/index.js";
import { chainRunner } from "./openbao-local-chain-deadline.js";
import { nodeFiles } from "./openbao-local-login-live.js";
import { runChainCommand } from "./openbao-local-chain-command.js";
import {
  chainStateRoot,
  openChainRecord,
} from "./openbao-local-chain-record.js";
import { realNamespaces, realWayBack } from "./openbao-local-chain-real.js";
import { realStartCheck } from "./openbao-local-chain-real-start.js";
import {
  realChainDeps,
  realCurrentContext,
} from "./openbao-local-chain-wire.js";

export async function runChainMain(args: readonly string[]): Promise<number> {
  const root = await findRoot();
  const runner = chainRunner();
  const stateRoot = chainStateRoot(root);
  const print = (line: string): void => console.log(line);
  return runChainCommand(args, {
    print,
    error: (line) => console.error(line),
    loadRepository: () => loadRepository("local", root),
    currentContext: () => realCurrentContext(runner),
    openRecord: () => openChainRecord(stateRoot, nodeFiles),
    buildDeps: (repository) =>
      realChainDeps({ repository, runner, root, stateRoot, print }),
    namespaces: realNamespaces(runner),
    startCheck: realStartCheck(root, stateRoot),
    wayBack: realWayBack(runner, stateRoot),
  });
}

if (process.argv[1] === import.meta.filename) {
  process.exitCode = await runChainMain(process.argv.slice(2));
}
