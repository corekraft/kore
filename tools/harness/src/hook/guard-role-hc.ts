import { commandOf } from "./guard-shell.js";
import { block, type Finding } from "./guard-verdict.js";

const RAW_VERBS = new Set(["send", "label", "run", "exec"]);
const RAW_HC_ROLES = new Set(["writer", "decision-page"]);

const rawHc = (segment: readonly string[]): boolean => {
  const { name, args } = commandOf(segment);
  return name === "hc" && args.some((arg) => RAW_VERBS.has(arg));
};

const setsHcTerminal = (segment: readonly string[]): boolean => {
  const { name, args } = commandOf(segment);
  const lead = name === "" ? segment.length : segment.length - args.length - 1;
  return segment
    .slice(0, lead)
    .some((word) => word.startsWith("HC_TERMINAL_ID="));
};

export function checkHcWrite(
  segment: readonly string[],
  role: string | undefined,
): Finding {
  if (
    !RAW_HC_ROLES.has(role ?? "") ||
    !(rawHc(segment) || setsHcTerminal(segment))
  ) {
    return null;
  }
  return block(
    "role-hc-raw",
    "`" +
      segment.join(" ") +
      "` drives or relabels a terminal by hand: a raw hc send, label, run or exec, or an HC_TERMINAL_ID prefix, can type into or relabel a terminal, and a label is what names a role. " +
      "Instead, message a session with `node skills/bin/harness.mjs session send <name> --message <text>`, or report with `node skills/bin/harness.mjs session report`.",
  );
}
