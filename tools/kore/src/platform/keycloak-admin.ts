import { randomBytes } from "node:crypto";
import type { Repository } from "../config/index.js";
import { withSecretsRedacted } from "../images/index.js";
import type { Runner } from "../runtime/index.js";
import { keycloakAdminUser } from "./keycloak-support.js";

export { ensureKeycloakProviderCredentials } from "./keycloak-provider-credentials.js";

const namespace = "keycloak";
const secretName = "keycloak-admin";
const fieldManager = "kore-keycloak-admin";

export async function ensureKeycloakAdmin(
  repository: Repository,
  runner: Runner,
): Promise<boolean> {
  const context = repository.environment.kubeContext;
  const { stdout } = await runner.run(
    "kubectl",
    [
      "--context",
      context,
      "--namespace",
      namespace,
      "get",
      "secret",
      secretName,
      "--ignore-not-found",
      "--output=name",
    ],
    { capture: true },
  );
  if (stdout.trim() !== "") {
    return false;
  }
  const password = randomBytes(24).toString("base64url");
  await withSecretsRedacted([password], async () => {
    await runner.run(
      "kubectl",
      [
        "--context",
        context,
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
          metadata: { name: secretName, namespace },
          type: "kubernetes.io/basic-auth",
          stringData: { username: keycloakAdminUser, password },
        }),
      },
    );
  });
  return true;
}
