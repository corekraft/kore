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
  /^node skills\/bin\/harness\.mjs (session report|decision post(?= (?:brief|verdict) ))((?: [A-Za-z0-9_./:=@+,-]+)*) <<([A-Za-z_][A-Za-z0-9_]*)$/;

/** A session report or decision post opener whose tag is unquoted: the harness, the command without `<<TAG`, and the tag. */
export interface UnquotedOpener {
  readonly harness: string;
  readonly command: string;
  readonly tag: string;
}

/** The unquoted-tag opener of a command's first line, or undefined when the first line is any other shape. */
export function unquotedOpener(command: string): UnquotedOpener | undefined {
  const match = UNQUOTED_OPENER.exec(command.split("\n")[0] as string);
  if (match === null) {
    return undefined;
  }
  // The regex always captures all three groups, so each is a string.
  const harness = match[1] as string;
  const args = match[2] as string;
  const tag = match[3] as string;
  return {
    harness,
    command: `node skills/bin/harness.mjs ${harness}${args}`,
    tag,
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
