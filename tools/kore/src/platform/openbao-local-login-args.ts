export interface ProofArgs {
  apply: boolean;
}

const flags = ["--apply"];

export function parseProofArgs(args: readonly string[]): ProofArgs {
  const unknown = args.find((arg) => !flags.includes(arg));
  if (unknown !== undefined) {
    throw new Error(
      `No flag named ${unknown}. The proof takes --apply, which applies the openbao-vault stack after its plan is read. Without it, the proof prints the plan and applies nothing.`,
    );
  }
  return { apply: args.includes("--apply") };
}
