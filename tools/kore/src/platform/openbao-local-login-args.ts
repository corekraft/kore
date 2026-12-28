export interface ProofArgs {
  apply: boolean;
}

export function parseProofArgs(args: readonly string[]): ProofArgs {
  const unknown = args.find((arg) => arg !== "--apply");
  if (unknown !== undefined) {
    throw new Error(
      `No flag named ${unknown}. The proof takes one flag: --apply, which applies the openbao-vault stack after its plan is read.`,
    );
  }
  return { apply: args.includes("--apply") };
}
