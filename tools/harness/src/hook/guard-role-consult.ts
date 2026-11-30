// The consult a factory read-only role may make (idea 0090): it hands a read to a reader with
// `harness session spawn --role reader`, and spawns nothing else. The spawn writes only through the
// harness (the session record and the ledger), never a path of the caller's choosing, and the reader
// it starts is bounded by its own read-only group. Anything that widens the spawn (a worktree, a
// branch, a tier override, a ledger path) or names a second role is refused by default.
import { HARNESS } from "./guard-role-writes.js";
import { commandOf } from "./guard-shell.js";

/** Options a consult never needs: each widens what the spawned session may do or what it costs. */
const WIDENING = ["--worktree", "--branch", "--model", "--effort", "--ledger"];

/** The values every --role option in the arguments names, as `--role x` or `--role=x`. */
function rolesNamed(args: readonly string[]): string[] {
  return args.flatMap((arg, index) => {
    if (arg === "--role") {
      return [args[index + 1] ?? ""];
    }
    return arg.startsWith("--role=") ? [arg.slice("--role=".length)] : [];
  });
}

/** `node skills/bin/harness.mjs session spawn --role reader ...`, with one --role and no widening option. */
export function spawnsReader(segment: readonly string[]): boolean {
  const { name, args } = commandOf(segment);
  if (
    name !== "node" ||
    !HARNESS.test(args[0] ?? "") ||
    args[1] !== "session" ||
    args[2] !== "spawn"
  ) {
    return false;
  }
  const roles = rolesNamed(args);
  const widens = args.some((arg) =>
    WIDENING.some((flag) => arg === flag || arg.startsWith(`${flag}=`)),
  );
  return roles.length === 1 && roles[0] === "reader" && !widens;
}
