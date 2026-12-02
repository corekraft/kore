import type { Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";

const gateCrd = "crd/koreapplicationadmission.constraints.gatekeeper.sh";

export async function declaredGateParameters(
  repository: Repository,
  runner: Runner,
): Promise<Set<string> | undefined> {
  let stdout: string;
  try {
    ({ stdout } = await runner.run(
      "kubectl",
      [
        "--context",
        repository.environment.kubeContext,
        "get",
        gateCrd,
        "--ignore-not-found",
        "--output",
        "json",
      ],
      { capture: true },
    ));
  } catch (error) {
    if (
      error instanceof CommandError &&
      /NotFound|not found/.test(error.result.stderr)
    ) {
      return undefined;
    }
    throw error;
  }
  if (stdout.trim() === "") {
    return undefined;
  }
  const versions =
    (
      JSON.parse(stdout) as {
        spec?: {
          versions?: {
            name?: string;
            schema?: {
              openAPIV3Schema?: {
                properties?: {
                  spec?: {
                    properties?: {
                      parameters?: { properties?: Record<string, unknown> };
                    };
                  };
                };
              };
            };
          }[];
        };
      }
    ).spec?.versions ?? [];
  const version = versions.find(({ name }) => name === "v1beta1");
  return new Set(
    Object.keys(
      version?.schema?.openAPIV3Schema?.properties?.spec?.properties?.parameters
        ?.properties ?? {},
    ),
  );
}
