import {
  featureEnabled,
  platformRecoveryHoldFlag,
  type Repository,
} from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";

export const configurationAppProject = "platform-configuration";

const MISSING_APPPROJECT = /NotFound|not found|doesn't have a resource type/;

interface SyncWindow {
  kind?: string;
  applications?: string[];
}

export function refuseRecover(repository: Repository): never {
  const { name } = repository.environment;
  const plainUp = `Run kore platform up --environment ${name} without --recover to install the platform with no hold.`;
  if (!featureEnabled(repository.environment, platformRecoveryHoldFlag)) {
    throw new Error(
      `--recover needs ${platformRecoveryHoldFlag} on in ${name}, and it is off there. ${plainUp}`,
    );
  }
  throw new Error(
    `--recover is refused in ${name}: no command applies the recovery hold yet, so ${platformRecoveryHoldFlag} on changes nothing. ${plainUp}`,
  );
}

export async function refuseWhileHoldLive(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  if (!featureEnabled(repository.environment, platformRecoveryHoldFlag)) {
    return;
  }
  const { name, kubeContext } = repository.environment;
  const read = [
    "--context",
    kubeContext,
    "-n",
    "argocd",
    "get",
    "appproject",
    configurationAppProject,
    "--output",
    "json",
  ];
  const stdout = await readAppProject(runner, read);
  if (stdout === undefined || !holdIsLive(stdout, kubeContext)) {
    return;
  }
  throw new Error(
    `The recovery hold is live in ${name}: Argo CD denies every sync in the ${configurationAppProject} AppProject. A plain kore platform up would lift it, so it is refused. Keep the hold with kore platform up --environment ${name} --recover; that command is refused until the hold is built.`,
  );
}

async function readAppProject(
  runner: Runner,
  read: readonly string[],
): Promise<string | undefined> {
  try {
    return (await runner.run("kubectl", read, { capture: true })).stdout;
  } catch (error) {
    if (
      error instanceof CommandError &&
      MISSING_APPPROJECT.test(error.result.stderr)
    ) {
      return undefined;
    }
    throw error;
  }
}

function holdIsLive(stdout: string, kubeContext: string): boolean {
  let project: { spec?: { syncWindows?: SyncWindow[] } };
  try {
    project = JSON.parse(stdout) as typeof project;
  } catch {
    throw new Error(
      `kubectl --context ${kubeContext} -n argocd get appproject ${configurationAppProject} returned output that is not JSON, so the recovery hold cannot be read; run kubectl --context ${kubeContext} -n argocd get appproject ${configurationAppProject} --output yaml`,
    );
  }
  return (project.spec?.syncWindows ?? []).some(
    (window) =>
      window.kind === "deny" && (window.applications ?? []).includes("*"),
  );
}
