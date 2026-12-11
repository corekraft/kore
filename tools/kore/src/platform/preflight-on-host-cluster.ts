import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { reasonOf, type MissingPrerequisite } from "./preflight-message.js";

const LOOPBACK_SERVER = /^https:\/\/127\.0\.0\.1(?::\d+)?\/?$/;
const SERVER_PATH = "{.clusters[0].cluster.server}";
const NAME = "on-host cluster";

export async function onHostClusterProblems(
  repository: Repository,
  runner: Runner,
): Promise<MissingPrerequisite[]> {
  const context = repository.environment.kubeContext;
  const fix = `use a kubeconfig with the context \`${context}\` and the server \`https://127.0.0.1:6443\``;
  let server: string;
  try {
    const result = await runner.run(
      "kubectl",
      [
        "config",
        "view",
        "--context",
        context,
        "--minify",
        "-o",
        `jsonpath=${SERVER_PATH}`,
      ],
      { capture: true },
    );
    server = result.stdout.trim();
  } catch (error) {
    return [
      {
        name: NAME,
        problem: `kubectl --context ${context} config view --minify did not succeed: ${reasonOf(error)}`,
        fix,
      },
    ];
  }
  if (LOOPBACK_SERVER.test(server)) {
    return [];
  }
  return [
    {
      name: NAME,
      problem: `the server of the ${context} context is not the API server on 127.0.0.1, so this run is not on the host`,
      fix,
    },
  ];
}
