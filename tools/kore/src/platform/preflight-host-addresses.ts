import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { gatewayNodePortProblems } from "./preflight-gateway-node-port.js";
import { reasonOf, type MissingPrerequisite } from "./preflight-message.js";

const NAMESPACE = "kore-system";
const CONFIG_MAP = "kore-host-addresses";
const NAME = "host addresses";
const BOUND = "10s";
const FLAGS_NEEDING_CONFIG_MAP = [
  "external-gateway",
  "platform-dns-host-address",
];
const FIX =
  "the host's addresses are published by the vps host run, which has no host to run on, because kore-vps expired; turn external-gateway and platform-dns-host-address off in the vps overlay, then rerun the preflight";

export async function hostAddressProblems(
  repository: Repository,
  runner: Runner,
): Promise<MissingPrerequisite[]> {
  return [
    ...(await gatewayNodePortProblems(repository)),
    ...(await configMapProblems(repository, runner)),
  ];
}

function needsConfigMap(repository: Repository): boolean {
  return FLAGS_NEEDING_CONFIG_MAP.some(
    (flag) => repository.environment.features?.[flag] === true,
  );
}

async function configMapProblems(
  repository: Repository,
  runner: Runner,
): Promise<MissingPrerequisite[]> {
  if (!needsConfigMap(repository)) {
    return [];
  }
  const context = repository.environment.kubeContext;
  let reply: string;
  try {
    const result = await runner.run(
      "kubectl",
      [
        "--context",
        context,
        "--namespace",
        NAMESPACE,
        "get",
        "configmap",
        CONFIG_MAP,
        "--ignore-not-found",
        `--request-timeout=${BOUND}`,
        "-o",
        "name",
      ],
      { capture: true },
    );
    reply = result.stdout.trim();
  } catch (error) {
    return [
      {
        name: NAME,
        problem: `kubectl --context ${context} get configmap ${CONFIG_MAP} did not succeed: ${reasonOf(error)}`,
        fix: FIX,
      },
    ];
  }
  if (reply === `configmap/${CONFIG_MAP}`) {
    return [];
  }
  return [
    {
      name: NAME,
      problem: `the ConfigMap ${CONFIG_MAP} in ${NAMESPACE} of ${context} is absent, so the components that read host addresses have none to publish`,
      fix: FIX,
    },
  ];
}
