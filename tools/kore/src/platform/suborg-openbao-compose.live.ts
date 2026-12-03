import {
  newSuborg,
  readerServiceAccount,
  suborgNamespace,
  suborgStore,
} from "./suborg-openbao-proof.live.js";

export function convergeArgs(cli: string, environment: string): string[] {
  return [cli, "local", "up", "--environment", environment];
}

export function convergeFailure(environment: string, code: number): string {
  return `kore local up --environment ${environment} exited ${code} while composing ${newSuborg}; it inherited this run's environment lock, so its own output above names the cause. Fix it on the throwaway copy and run the proof again`;
}

export function compositionGaps({
  namespaceFound,
  readerFound,
  storeFound,
}: {
  namespaceFound: boolean;
  readerFound: boolean;
  storeFound: boolean;
}): string[] {
  const namespace = suborgNamespace(newSuborg);
  const missing = [
    namespaceFound ? undefined : `the ${namespace} namespace`,
    readerFound
      ? undefined
      : `the ${readerServiceAccount} ServiceAccount in ${namespace}`,
    storeFound ? undefined : `the ${suborgStore(newSuborg)} store`,
  ].filter((name): name is string => name !== undefined);
  return missing.map(
    (name) =>
      `${name} is missing after kore local up converged the copy with ${newSuborg}'s record: the suborg composition (#1595) creates it`,
  );
}
