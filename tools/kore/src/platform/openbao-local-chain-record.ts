import { chainStateDirectoryName } from "./openbao-local-login-names.js";
import {
  recordPath,
  StateRecord,
  type StateFiles,
} from "./openbao-local-login-state.js";
import type { ChainRecord } from "./openbao-local-chain-run.js";

export function chainStateRoot(root: string): string {
  return `${root}/${chainStateDirectoryName}`;
}

export async function openChainRecord(
  stateRoot: string,
  files: StateFiles,
): Promise<ChainRecord> {
  await files.makeDirectory(stateRoot);
  const path = recordPath(stateRoot);
  return (
    (await StateRecord.load(path, files)) ??
    (await StateRecord.create(path, files))
  );
}
