export interface ProofArgs {
  apply: boolean;
  remove: boolean;
}

const flags = ["--apply", "--remove"];

export function parseProofArgs(args: readonly string[]): ProofArgs {
  const unknown = args.find((arg) => !flags.includes(arg));
  if (unknown !== undefined) {
    throw new Error(
      `No flag named ${unknown}. The proof takes --apply, which applies the openbao-vault stack after its plan is read, and --remove, which also removes the release, the namespace, the volumes and the seal key of the proof. Only a person runs --remove. Without it, the proof keeps those objects.`,
    );
  }
  return {
    apply: args.includes("--apply"),
    remove: args.includes("--remove"),
  };
}
