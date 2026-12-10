import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  registryAddress,
  registryPullSecret,
  withSecretsRedacted,
  type RegistryCredential,
} from "./registry-auth.js";

export async function applyRegistryPullSecret(
  repository: Repository,
  runner: Runner,
  namespace: string,
  credential: RegistryCredential,
): Promise<void> {
  await withSecretsRedacted([credential.password], async () => {
    await runner.run(
      "kubectl",
      [
        "--context",
        repository.environment.kubeContext,
        "apply",
        "--server-side",
        "--field-manager=kore-app",
        "--force-conflicts",
        "--filename=-",
      ],
      {
        capture: true,
        input: JSON.stringify({
          apiVersion: "v1",
          kind: "List",
          items: [
            registryPullSecret(
              registryAddress(repository),
              credential,
              namespace,
            ),
          ],
        }),
      },
    );
  });
}
