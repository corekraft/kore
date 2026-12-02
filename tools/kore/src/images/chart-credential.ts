import { chartRepositoryUrls, type Repository } from "../config/index.js";
import {
  koreManagesRegistryAuth,
  loadRegistryCredential,
  registryAddress,
  withSecretsRedacted,
} from "./registry-auth.js";
import type { Runner } from "../runtime/index.js";

const argocdNamespace = "argocd";
const fieldManager = "kore-chart-credential";

export async function applyChartCredential(
  repository: Repository,
  runner: Runner,
): Promise<boolean> {
  const address = registryAddress(repository);
  const urls = repository.chartDelivery
    ? chartRepositoryUrls(repository.chartDelivery).filter(
        (url) => url === address || url.startsWith(`${address}/`),
      )
    : [];
  if (urls.length === 0 || !koreManagesRegistryAuth(repository)) {
    return false;
  }
  const { username, password } = await loadRegistryCredential(
    repository,
    runner,
    "read",
  );
  await withSecretsRedacted([password], async () => {
    for (const [index, url] of urls.entries()) {
      const name = `kore-platform-charts-${index}`;
      await runner.run(
        "kubectl",
        [
          "--context",
          repository.environment.kubeContext,
          "apply",
          "--server-side",
          `--field-manager=${fieldManager}`,
          "--force-conflicts",
          "--filename=-",
        ],
        {
          capture: true,
          input: JSON.stringify({
            apiVersion: "v1",
            kind: "Secret",
            metadata: {
              name,
              namespace: argocdNamespace,
              labels: { "argocd.argoproj.io/secret-type": "repo-creds" },
            },
            type: "Opaque",
            stringData: {
              type: "oci",
              url: `oci://${url}`,
              username,
              password,
            },
          }),
        },
      );
    }
  });
  return true;
}
