export const RUN_ROOT_PREFIX = "kore-test-run-";

export function isOwnRunRoot(name: string, pid: number): boolean {
  return name.startsWith(RUN_ROOT_PREFIX + pid + "-");
}

type Kill = (pid: number, signal: 0) => boolean;

export function runIsAlive(
  pid: number,
  kill: Kill = (target, signal) => process.kill(target, signal),
): boolean {
  try {
    kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ESRCH";
  }
}

function runIdOf(name: string, prefix: string): number | undefined {
  if (!name.startsWith(prefix)) {
    return undefined;
  }
  const match = /^(\d+)-/.exec(name.slice(prefix.length));
  return match === null ? undefined : Number(match[1]);
}

export function staleHostRoots(
  prefix: string,
  names: readonly string[],
  isAlive: (pid: number) => boolean,
): string[] {
  return names.filter((name) => {
    const pid = runIdOf(name, prefix);
    return pid !== undefined && !isAlive(pid);
  });
}
