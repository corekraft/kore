import {
  featureEnabled,
  platformDnsFlag,
  type Repository,
} from "../config/index.js";
import {
  ensureResolver,
  systemResolverHost,
  terminalConfirm,
} from "../resolver/index.js";
import type { Runner } from "../runtime/index.js";

export async function withHostResolver<Result>(
  repository: Repository,
  runner: Runner,
  work: () => Promise<Result>,
): Promise<Result> {
  if (!featureEnabled(repository.environment, platformDnsFlag)) {
    return await work();
  }
  const resolved = await ensureResolver(
    repository.environment,
    runner,
    systemResolverHost(),
    { confirm: terminalConfirm(Boolean(process.stdin.isTTY)) },
  );
  if (resolved.status === "installed" || resolved.status === "updated") {
    process.stderr.write(
      `${resolved.status} the host resolver file ${resolved.path}\n`,
    );
  }
  const result = await work();
  if ("next" in resolved) {
    process.stderr.write(`next: ${resolved.next}\n`);
  }
  return result;
}
