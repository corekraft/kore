import {
  featureEnabled,
  platformRecoveryHoldFlag,
  type Repository,
} from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";

export const configurationAppProject = "platform-configuration";

const MISSING_APPPROJECT = /\(NotFound\)|doesn't have a resource type/;

interface SyncWindow {
  kind?: string;
  applications?: string[];
}

interface AppProjectRead {
  spec?: { syncWindows?: SyncWindow[] };
}

export function refuseRecover(repository: Repository): never {
  const { name } = repository.environment;
  throw new Error(
    `--recover is refused in ${name}: no command applies the recovery hold yet, so --recover stays refused whatever ${platformRecoveryHoldFlag} is. Run kore platform up --environment ${name} without --recover to install the platform with no hold.`,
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
    `A deny-all sync window is live on the ${configurationAppProject} AppProject in ${name}, so a plain kore platform up is refused: it would re-render that AppProject without the window. The window comes from a recovery hold or from the maintenance hold in the chart values, and no command clears it yet. Clear it by hand only once the restore it guards is confirmed: kubectl --context ${kubeContext} -n argocd patch appproject ${configurationAppProject} --type json -p '[{"op":"remove","path":"/spec/syncWindows"}]'. kore platform up --environment ${name} --recover is the command that creates such a window, and it is refused until the recovery hold is built.`,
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
  let project: AppProjectRead;
  try {
    project = JSON.parse(stdout);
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
