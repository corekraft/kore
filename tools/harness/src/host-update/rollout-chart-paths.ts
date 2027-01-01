export const CHART_SOURCES: Readonly<Record<string, string>> = {
  "opa-authorizer": "infra/charts/opa-authorizer",
  "kore-postgresql-api": "infra/apis/postgresql",
  "kore-policy-templates": "infra/policies/gatekeeper/templates",
  "kore-policy-constraints": "infra/policies/gatekeeper/constraints",
  "kore-policy-sync": "infra/charts/kore-policy-sync",
  "kore-hostname-ownership-templates":
    "infra/charts/kore-hostname-ownership-templates",
  "kore-hostname-ownership": "infra/charts/kore-hostname-ownership",
  "kore-external-gateway-admission-templates":
    "infra/charts/kore-external-gateway-admission-templates",
  "kore-external-gateway-admission":
    "infra/charts/kore-external-gateway-admission",
  "kore-workload-defaults-templates":
    "infra/charts/kore-workload-defaults-templates",
  "kore-workload-defaults": "infra/charts/kore-workload-defaults",
  "kore-pvc-ownership-templates": "infra/charts/kore-pvc-ownership-templates",
  "kore-pvc-ownership": "infra/charts/kore-pvc-ownership",
  "kore-local-tls": "infra/charts/platform-certificate",
  "kore-agent-sandbox-runtime-classes": "infra/charts/platform-runtime-classes",
  "kore-platform-config": "infra/charts/platform-config",
  "kore-canary-prober": "infra/charts/canary-prober",
  "kore-signin-test-user": "infra/charts/signin-test-user",
  "kore-image-digest-check": "infra/charts/image-digest-check",
  "kore-hostname-ownership-listener-sets-templates":
    "infra/charts/kore-hostname-ownership-listener-sets-templates",
  "kore-hostname-ownership-listener-sets":
    "infra/charts/kore-hostname-ownership-listener-sets",
};

export const CHART_PACKAGE_SCRIPT =
  ".github/scripts/package-platform-charts.sh";

export const CHART_PATHS: readonly string[] = [
  CHART_PACKAGE_SCRIPT,
  ...Object.values(CHART_SOURCES),
];
