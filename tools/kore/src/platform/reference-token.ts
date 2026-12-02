import type { Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";

const namespace = "reference";
const secretName = "reference-app";
const key = "API_TOKEN";

export async function readReferenceApiToken(
  repository: Repository,
  runner: Runner,
): Promise<string> {
  let encoded: string;
  try {
    encoded = (
      await runner.run(
        "kubectl",
        [
          "--context",
          repository.environment.kubeContext,
          "--namespace",
          namespace,
          "get",
          `secret/${secretName}`,
          `--output=jsonpath={.data.${key}}`,
        ],
        { capture: true },
      )
    ).stdout.trim();
  } catch (error) {
    if (error instanceof CommandError) {
      throw new Error(
        `cannot read ${key} from Secret ${namespace}/${secretName}: run \`kore app up reference\` so the Secret exists, then retry`,
        { cause: error },
      );
    }
    throw error;
  }
  const token = Buffer.from(encoded, "base64").toString("utf8").trim();
  if (!/^[a-f0-9]{64}$/.test(token)) {
    throw new Error(
      `Secret ${namespace}/${secretName} has an empty or malformed ${key}; run \`kore app up reference\` to regenerate it`,
    );
  }
  return token;
}
