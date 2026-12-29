import type { PlannedChange } from "./openbao-local-login-parse.js";

const applyGateAddress = "terraform_data.apply_gate";

function isApplyGateReplace({ address, actions }: PlannedChange): boolean {
  return (
    address === applyGateAddress &&
    [...actions].sort().join(",") === "create,delete"
  );
}

export function secondPlanRefusal(
  changes: PlannedChange[],
): string | undefined {
  const refused = changes.filter((change) => !isApplyGateReplace(change));
  if (refused.length === 0) {
    return undefined;
  }
  const named = refused
    .map(({ address, actions }) => `${address} (${actions.join("+")})`)
    .join(", ");
  return `The second plan after the apply still changes ${named}. Only an empty plan passes this check, or the replace of ${applyGateAddress} alone. Read the changes of the stack's plan and fix the cause before the next apply.`;
}
