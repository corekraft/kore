import type { Runner } from "../runtime/index.js";
import { loadExample } from "./example.js";
import { lanesProofDownRun } from "./down-run.js";
import { lanesProofDown } from "./down.js";
import { lanesProofToken } from "./token.js";
import { lanesProofUp } from "./up.js";

export async function lanesProofCommand(input: {
  action: string | undefined;
  repository: { root: string };
  runner: Runner;
  parsed?: { positional: string[]; flags: Map<string, string | boolean> };
}): Promise<number> {
  const scope = { root: input.repository.root, runner: input.runner };
  if (input.action === "up") {
    const example = input.parsed?.flags.has("example")
      ? await loadExample(scope.root)
      : undefined;
    const started = await lanesProofUp({ ...scope, example });
    process.stdout.write(`${JSON.stringify(started, null, 2)}\n`);
    return 0;
  }
  if (input.action === "down") {
    const name = input.parsed?.positional[0];
    if (name !== undefined) {
      await lanesProofDownRun(scope, name);
    } else {
      await lanesProofDown(scope);
    }
    return 0;
  }
  if (input.action === "token") {
    const flags = input.parsed?.flags;
    const scopes = flags?.get("scopes");
    const user = flags?.get("user");
    const token = await lanesProofToken({
      runner: input.runner,
      scopes: typeof scopes === "string" ? scopes : undefined,
      user: typeof user === "string" ? user : undefined,
    });
    process.stdout.write(`${token}\n`);
    return 0;
  }
  throw new Error(
    `No action named "${input.action ?? ""}". Run \`kore lanes-proof up\`, \`kore lanes-proof down\`, \`kore lanes-proof token\` or \`kore lanes-proof record --calls <json list>\`.`,
  );
}
