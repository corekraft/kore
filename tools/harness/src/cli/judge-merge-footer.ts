import { JudgeError, parseDeclaration } from "../judge/index.js";
import type { FileSystem } from "../runtime/index.js";

const CONFIG = "release-please-config.json";

export async function releaseFooterPattern(
  fs: FileSystem,
  root: string,
): Promise<string> {
  const config = JSON.parse(await fs.readFile(`${root}/${CONFIG}`)) as {
    "pull-request-footer"?: unknown;
  };
  const footer = config["pull-request-footer"];
  const declaration =
    typeof footer === "string" ? parseDeclaration(footer) : undefined;
  if (declaration?.ok !== true) {
    throw new JudgeError(
      `The pull-request-footer in ${CONFIG} declares no safety pattern. Add one \`Safety pattern: <pattern>\` line to it, then rerun \`harness judge merge\` for the release pull request.`,
    );
  }
  return declaration.pattern;
}
