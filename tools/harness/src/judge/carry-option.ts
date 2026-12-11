import type { FileSystem } from "../runtime/index.js";
import type { CarryOption } from "./checks-review.js";
import { localFlagOn } from "./self-change-flag.js";
import { VERDICT_CARRY_FLAG } from "./verdict-carry.js";

export type { CarryOption };

export function carryOption(
  view: { readonly baseRefName?: string | undefined },
  carryOn: boolean,
): CarryOption {
  return { base: view.baseRefName ?? "", carryOn };
}

export async function carryOf(
  fs: FileSystem,
  root: string,
  view: { readonly baseRefName?: string | undefined },
): Promise<CarryOption> {
  return carryOption(view, await localFlagOn(fs, root, VERDICT_CARRY_FLAG));
}
