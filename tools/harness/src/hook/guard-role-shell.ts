// The read-only roles' shell (ADR 0078): what a read-only role's Bash call may run. Reads from the
// shared allowlist and the read-only harness commands pass; a substitution, an environment prefix,
// raw pane input and any write are refused. A factory role keeps the harness commands its live
// definition runs (the advisor's `decision make`), and a role whose job hands reads to a reader may
// spawn one and wait on it (idea 0090).
import { HC_READS, readMayRun } from "./guard-role-allow.js";
import { spawnsReader } from "./guard-role-consult.js";
import {
  CONSULTING_ROLES,
  ROLE_HARNESS,
  SPAWNED_ROLES,
} from "./guard-roles.js";
import {
  notifiesFinish,
  notRead,
  readOnly,
  sendsToPane,
  setsEnvironment,
  useNotify,
  writes,
} from "./guard-role-writes.js";
import { splitSegments } from "./guard-shell.js";
import { shellOutsideBodies, unquotedOpener } from "./guard-heredoc.js";
import { unquotedTag } from "./guard-heredoc-tag.js";
import { type Finding } from "./guard-verdict.js";

const SPAWNED_ROLE_SET = new Set<string>(SPAWNED_ROLES);
const CONSULTING_ROLE_SET = new Set<string>(CONSULTING_ROLES);

/** The harness commands the read-only roles may run; each is read-only. */
const HARNESS_READS = [
  "plan active",
  "idea list",
  "idea show",
  "flow report",
  "ledger list",
  "session report",
  "session send",
];

/**
 * The decision-brief roles post a brief or a verdict through `harness decision post` (ADR 0191, #2251),
 * the one posting command they are given; the other read-only roles are not.
 */
const DECISION_POSTS = ["decision post"];
const DECISION_ROLE_SET = new Set<string>(["researcher", "challenger"]);

const finishes = (role: string, segment: readonly string[]): boolean =>
  SPAWNED_ROLE_SET.has(role) && notifiesFinish(segment);

/** A consulting role's reader spawn (guard-role-consult.ts), which no read allowlist names. */
const consults = (role: string, segment: readonly string[]): boolean =>
  CONSULTING_ROLE_SET.has(role) && spawnsReader(segment);

/** The harness commands a read-only role may run: the shared reads, its own kept commands, and `session wait` for a role that consults a reader. */
const harnessFor = (role: string): readonly string[] => [
  ...HARNESS_READS,
  ...(ROLE_HARNESS[role] ?? []),
  ...(DECISION_ROLE_SET.has(role) ? DECISION_POSTS : []),
  ...(CONSULTING_ROLE_SET.has(role) ? ["session wait"] : []),
];

/** The finding for a read-only role's Bash command; null when every segment is a read the role may run. */
export function checkReadOnlyBash(role: string, command: string): Finding {
  // An unquoted tag on a report or post the role may run: the shell expands its body, so name the quoted form (#2736).
  const opener = unquotedOpener(command);
  if (opener !== undefined && harnessFor(role).includes(opener.harness)) {
    return unquotedTag(opener.command, opener.tag);
  }
  // A quoted heredoc's body is data, so the shell is read without it; an unquoted body still expands.
  const shell = shellOutsideBodies(command);
  // A substitution runs a command the segment check never sees.
  if (/\$\(|`|<\(|>\(/.test(shell)) {
    return notRead("A command substitution");
  }
  const segments = splitSegments(shell);
  const prefixed = segments.find(setsEnvironment);
  if (prefixed !== undefined) {
    const what = `\`${prefixed.join(" ")}\`, which sets an environment variable or changes shell state,`;
    return notRead(what);
  }
  // Only a role a brief asks for the notice is pointed at it.
  const typing = SPAWNED_ROLE_SET.has(role)
    ? segments.find(sendsToPane)
    : undefined;
  if (typing !== undefined) {
    return useNotify(`\`${typing.join(" ")}\``);
  }
  const writer = segments.find(writes);
  if (writer !== undefined) {
    return readOnly(`\`${writer.join(" ")}\``);
  }
  const unknown = segments.find(
    (segment) =>
      !finishes(role, segment) &&
      !consults(role, segment) &&
      !readMayRun(segment, harnessFor(role), HC_READS),
  );
  return unknown === undefined
    ? null
    : notRead(
        `\`${unknown.join(" ")}\`, which is not a known read-only command,`,
      );
}
