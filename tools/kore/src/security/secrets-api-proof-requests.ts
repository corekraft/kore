import {
  proofSecretPath,
  proofSuborg,
  type ProofNames,
} from "./secrets-api-proof.js";

export interface OpenBaoRequest {
  method: string;
  path: string;
  body: unknown;
}

export interface OpenBaoSetupInput {
  policy: string;
  kubernetesHost?: string;
  kubernetesCaCert?: string;
  tokenReviewerJwt?: string;
}

export function openBaoSetupRequests(
  names: ProofNames,
  input: OpenBaoSetupInput,
): OpenBaoRequest[] {
  const role = `secrets-api-${proofSuborg}`;
  return [
    {
      method: "POST",
      path: "/v1/sys/mounts/kore-suborgs",
      body: { type: "kv", options: { version: "2" } },
    },
    {
      method: "POST",
      path: "/v1/sys/auth/kubernetes",
      body: { type: "kubernetes" },
    },
    {
      method: "POST",
      path: "/v1/auth/kubernetes/config",
      body: {
        kubernetes_host:
          input.kubernetesHost ?? "https://kubernetes.default.svc",
        ...(input.kubernetesCaCert === undefined
          ? {}
          : { kubernetes_ca_cert: input.kubernetesCaCert }),
        ...(input.tokenReviewerJwt === undefined
          ? {}
          : { token_reviewer_jwt: input.tokenReviewerJwt }),
      },
    },
    {
      method: "PUT",
      path: `/v1/sys/policies/acl/${role}`,
      body: { policy: input.policy },
    },
    {
      method: "POST",
      path: `/v1/auth/kubernetes/role/${role}`,
      body: {
        bound_service_account_names: ["secrets-api"],
        bound_service_account_namespaces: [names.namespace],
        audience: "openbao",
        token_policies: [role],
        token_ttl: 60,
        token_max_ttl: 60,
        token_no_default_policy: true,
      },
    },
  ];
}

export function openBaoSeedRequest(
  value: string,
  secretPath: string = proofSecretPath,
): OpenBaoRequest {
  return {
    method: "POST",
    path: `/v1/kore-suborgs/data/${proofSuborg}/${secretPath}`,
    body: { data: { value } },
  };
}
