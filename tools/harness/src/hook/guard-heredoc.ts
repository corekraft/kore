const ALLOWED_OPENER =
  /^node skills\/bin\/harness\.mjs (?:session (?:report|send)|decision post (?:brief|verdict))(?: [A-Za-z0-9_./:=@+,-]+)* <<'([A-Za-z_][A-Za-z0-9_]*)'$/;

const UNQUOTED_OPENER =
  /^node skills\/bin\/harness\.mjs (?:session report|decision post(?= (?:brief|verdict) ))(?: [A-Za-z0-9_./:=@+,-]+)* <<[A-Za-z_][A-Za-z0-9_]*$/;

export interface UnquotedOpener {
  readonly harness: string;
  readonly command: string;
  readonly tag: string;
}

export function unquotedOpener(command: string): UnquotedOpener | undefined {
  const line = command.split("\n", 1).join("");
  if (!UNQUOTED_OPENER.test(line)) {
    return undefined;
  }
  const at = line.lastIndexOf(" <<");
  return {
    harness: line.startsWith("node skills/bin/harness.mjs session report")
      ? "session report"
      : "decision post",
    command: line.slice(0, at),
    tag: line.slice(at + " <<".length),
  };
}

export function shellOutsideBodies(command: string): string {
  const lines = command.split("\n");
  const tag = ALLOWED_OPENER.exec(lines[0] as string)?.[1];
  if (tag === undefined) {
    return command;
  }
  const end = lines.indexOf(tag, 1);
  return [lines[0], ...(end === -1 ? [] : lines.slice(end + 1))].join("\n");
}
