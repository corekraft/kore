import type { Runner } from "../runtime/index.js";
import { lanesProofDownRun } from "./down-run.js";
import { lanesProofDown } from "./down.js";
import { runNamePattern } from "./run-name.js";
import type { LanesProofScope } from "./settings.js";
import { lanesProofToken } from "./token.js";
import { lanesProofUp, lanesProofUpBeside } from "./up.js";

type Flags = Map<string, string | boolean> | undefined;

export async function lanesProofCommand(input: {
  action: string | undefined;
  repository: { root: string };
  runner: Runner;
  parsed?: { positional: string[]; flags: Map<string, string | boolean> };
}): Promise<number> {
  const scope = { root: input.repository.root, runner: input.runner };
  if (input.action === "up") {
    return await upAction(scope, input.parsed?.flags);
  }
  if (input.action === "down") {
    return await downAction(scope, input.parsed?.positional[0]);
  }
  if (input.action === "token") {
    return await tokenAction(scope, input.parsed?.flags);
  }
  throw new Error(
    `No action named "${input.action ?? ""}". Run \`kore lanes-proof up\`, \`kore lanes-proof down\` or \`kore lanes-proof token\`.`,
  );
}

async function upAction(scope: LanesProofScope, flags: Flags): Promise<number> {
  const flag = flags?.get("beside");
  if (flag !== undefined && flag !== true) {
    throw new Error(
      `--beside takes no value, but it got "${flag}". Put --beside after up with no word after it: \`kore lanes-proof up --beside\`.`,
    );
  }
  const started = flag === true
    ? await lanesProofUpBeside(scope)
    : await lanesProofUp(scope);
  process.stdout.write(`${JSON.stringify(started, null, 2)}\n`);
  return 0;
}

async function downAction(scope: LanesProofScope, name: string | undefined): Promise<number> {
  if (name !== undefined) {
    await lanesProofDownRun(scope, name);
  } else {
    await lanesProofDown(scope);
  }
  return 0;
}

async function tokenAction(scope: LanesProofScope, flags: Flags): Promise<number> {
  const run = flags?.get("run");
  if (run !== undefined && (typeof run !== "string" || !runNamePattern.test(run))) {
    throw new Error(
      "--run takes a run name such as lanes-proof-<12 hex>-<6 hex>. Run `kore lanes-proof up --beside` to start a run, then pass the name it prints after --run.",
    );
  }
  const scopes = flags?.get("scopes");
  const user = flags?.get("user");
  const token = await lanesProofToken({
    root: scope.root,
    runner: scope.runner,
    run: typeof run === "string" ? run : undefined,
    scopes: typeof scopes === "string" ? scopes : undefined,
    user: typeof user === "string" ? user : undefined,
  });
  process.stdout.write(`${token}\n`);
  return 0;
}
