import { join } from "node:path";
import { nodeFiles } from "./openbao-local-login-live.js";
import { stateDirectoryName } from "./openbao-local-login-names.js";
import { recordPath, StateRecord } from "./openbao-local-login-state.js";
import {
  checkStaleStart,
  type StartCheckInput,
} from "./openbao-local-chain-stale-start.js";

export function realStartCheck(
  root: string,
  stateRoot: string,
): (check: StartCheckInput) => Promise<void> {
  const loginPath = recordPath(join(root, stateDirectoryName));
  return (check) =>
    checkStaleStart({
      ...check,
      loginPath,
      login: () => StateRecord.load(loginPath, nodeFiles),
      stateRoot,
      files: nodeFiles,
    });
}
