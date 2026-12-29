import { fileURLToPath } from "node:url";
import { parseProofArgs } from "./openbao-local-login-args.js";
import { reasonOf } from "./openbao-local-login-calls.js";
import { runLocalLoginProof } from "./openbao-local-login-live.js";
import type { ProofOutcome } from "./openbao-local-login-proof.js";

export interface ProofCommand {
  run: (options: {
    apply: boolean;
    remove: boolean;
    print: (line: string) => void;
  }) => Promise<ProofOutcome>;
  print: (line: string) => void;
  error: (line: string) => void;
}

const localCommand: ProofCommand = {
  run: runLocalLoginProof,
  print: (line) => console.log(line),
  error: (line) => console.error(line),
};

function closingLine(outcome: ProofOutcome, remove: boolean): string {
  if (outcome === "applied") {
    return "The first login of OpenBao is proved on k3d-kore-local.";
  }
  if (remove) {
    return "The plan is printed and nothing is applied. Read it, then rerun with --apply for the first apply.";
  }
  return "The plan is printed and nothing is applied. The namespace stays, so a second run needs a new cluster.";
}

export async function runProofCommand(
  args: readonly string[],
  command: ProofCommand = localCommand,
): Promise<number> {
  let flags: ReturnType<typeof parseProofArgs>;
  try {
    flags = parseProofArgs(args);
  } catch (error) {
    command.error(reasonOf(error));
    return 2;
  }
  try {
    const outcome = await command.run({
      apply: flags.apply,
      remove: flags.remove,
      print: command.print,
    });
    command.print(closingLine(outcome, flags.remove));
    return 0;
  } catch (error) {
    command.error(reasonOf(error));
    return 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await runProofCommand(process.argv.slice(2));
}
