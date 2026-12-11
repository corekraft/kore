import type { CliDeps } from "../runtime/index.js";
import type { CarryOption } from "./checks-review.js";
import { localFlagOn } from "./self-change-flag.js";
import { VERDICT_CARRY_FLAG } from "./verdict-carry.js";

export type { CarryOption };
export type CarryDeps = Pick<CliDeps, "fs" | "stderr">;

export async function carryOf(
  deps: CarryDeps,
  root: string,
  view: { readonly baseRefName?: string | undefined },
): Promise<CarryOption> {
  return {
    base: view.baseRefName ?? "",
    carryOn: await localFlagOn(deps.fs, root, VERDICT_CARRY_FLAG),
    warn: (line) => deps.stderr(`${line}\n`),
  };
}
