// A heredoc's body is data only for the one command that carries it: a session report or send, or a decision
// post brief or verdict. Every other heredoc is left whole, so its body is read as shell and refused when it holds
// a write. The guard models no bash: one strict line shape is allowed, and anything else strips nothing. This
// parse only decides what is shell; role gating (guard-role.ts) still decides who may run the command.

/**
 * The only first lines whose heredoc body is dropped: `node skills/bin/harness.mjs session report|send` or
 * `node skills/bin/harness.mjs decision post brief|verdict`, plain word arguments (no quotes, `$`, backticks,
 * operators or redirections) and a quoted `<<'TAG'` opener at the end.
 */
const ALLOWED_OPENER =
  /^node skills\/bin\/harness\.mjs (?:session (?:report|send)|decision post (?:brief|verdict))(?: [A-Za-z0-9_./:=@+,-]+)* <<'([A-Za-z_][A-Za-z0-9_]*)'$/;

/**
 * The first line of a session report, or a decision post brief or verdict, whose heredoc tag is unquoted: the same plain
 * words as ALLOWED_OPENER, ending in `<<TAG` with no quotes. The shell expands such a body, so the guard names the
 * quoted form to retype.
 */
const UNQUOTED_OPENER =
  /^node skills\/bin\/harness\.mjs (?:session report|decision post(?= (?:brief|verdict) ))(?: [A-Za-z0-9_./:=@+,-]+)* <<[A-Za-z_][A-Za-z0-9_]*$/;

/** A session report or decision post opener whose tag is unquoted: the harness, the command without `<<TAG`, and the tag. */
export interface UnquotedOpener {
  readonly harness: string;
  readonly command: string;
  readonly tag: string;
}

/** The unquoted-tag opener of a command's first line, or undefined when the first line is any other shape. */
export function unquotedOpener(command: string): UnquotedOpener | undefined {
  const line = command.split("\n", 1).join("");
  if (!UNQUOTED_OPENER.test(line)) {
    return undefined;
  }
  // The shape allows one `<<`, before the tag, which is the last word and holds no `<`.
  const at = line.lastIndexOf(" <<");
  return {
    harness: line.startsWith("node skills/bin/harness.mjs session report")
      ? "session report"
      : "decision post",
    command: line.slice(0, at),
    tag: line.slice(at + " <<".length),
  };
}

/**
 * The shell a command runs, with the body of an allowed session report or send, or decision post brief or verdict,
 * heredoc removed. A command whose first line is anything else is returned whole. The lines after the terminator
 * stay, so a command placed after it is still checked (shellText cuts them).
 */
export function shellOutsideBodies(command: string): string {
  const lines = command.split("\n");
  const tag = ALLOWED_OPENER.exec(lines[0] as string)?.[1];
  if (tag === undefined) {
    return command;
  }
  const end = lines.indexOf(tag, 1);
  return [lines[0], ...(end === -1 ? [] : lines.slice(end + 1))].join("\n");
}
