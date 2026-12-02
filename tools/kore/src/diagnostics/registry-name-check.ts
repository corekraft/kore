import { registryByName, registryHostname } from "../config/index.js";
import type { Repository } from "../config/index.js";
import { registryNameProblem } from "../images/index.js";
import type { Runner } from "../runtime/index.js";
import type { Check } from "./doctor.js";

export async function registryNameCheck(
  repository: Repository,
  runner: Runner,
): Promise<Check[]> {
  const { environment } = repository;
  if (!registryByName(environment)) {
    return [];
  }
  const base = { name: "registry:name", required: false } as const;
  try {
    const problem = await registryNameProblem(repository, runner);
    return [
      problem === undefined
        ? {
            ...base,
            status: "pass",
            message: `${registryHostname(environment)} answers /v2/ with the registry's own certificate`,
          }
        : { ...base, status: "warn", message: problem },
    ];
  } catch (error) {
    return [
      {
        ...base,
        status: "warn",
        message: error instanceof Error ? error.message : String(error),
      },
    ];
  }
}
