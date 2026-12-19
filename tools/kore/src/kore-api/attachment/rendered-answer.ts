import type { Answer } from "./attach.js";

export interface RenderResult<Block = unknown> {
  product: string;
  block?: Block;
}

export function renderedAnswer<Block>(result: RenderResult<Block>): Answer {
  if (result.block !== undefined) {
    return { kind: "accepted" };
  }
  return {
    kind: "refused",
    reason: `The product ${result.product} has no rendered block for this member. The release did not carry one.`,
    nextStep: `Render the ${result.product} block into the release, then deploy again.`,
  };
}
