import { randomBytes } from "node:crypto";
import type { Repository } from "../config/index.js";
import { withSecretsRedacted } from "../images/index.js";
import type { Runner } from "../runtime/index.js";

const namespace = "backstage";
const keycloakNamespace = "keycloak";
const secretName = "backstage-oidc";
const fieldManager = "kore-backstage-oidc";

const secret = (
  inNamespace: string,
  stringData: Record<string, string>,
): object => ({
  apiVersion: "v1",
  kind: "Secret",
  metadata: { name: secretName, namespace: inNamespace },
  type: "Opaque",
  stringData,
});

export async function ensureBackstageOidc(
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
  const clientSecret = randomBytes(24).toString("base64url");
  const cookieSecret = randomBytes(24).toString("base64url");
  const apply = async (items: object[]): Promise<void> => {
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
        input: JSON.stringify({ apiVersion: "v1", kind: "List", items }),
      },
    );
  };
  await withSecretsRedacted([clientSecret, cookieSecret], async () => {
    await apply([secret(keycloakNamespace, { "client-secret": clientSecret })]);
    await apply([
      { apiVersion: "v1", kind: "Namespace", metadata: { name: namespace } },
      secret(namespace, {
        "client-secret": clientSecret,
        "cookie-secret": cookieSecret,
      }),
    ]);
  });
  return true;
}
