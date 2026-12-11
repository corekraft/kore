export const HELD = "--hold";

const HARNESS_BUNDLE = /(^|[\\/])harness\.mjs$/;
const SESSION_FLAGS = ["--role", "--model", "--effort", "--name"];
const BRIEF_POINTER =
  /^Your brief is longer than one command line can carry, so it is in (.+)\. Read that file in full and do the work it describes\.$/;

export interface InlineBrief {
  name: string;
  brief: string;
  argv: string[];
}

interface Session {
  name: string;
  operand: string;
}

function sessionOf(argv: readonly string[]): Session | undefined {
  const [node, bundle, session, exec, ...rest] = argv;
  if (
    node !== "node" ||
    bundle === undefined ||
    !HARNESS_BUNDLE.test(bundle) ||
    session !== "session" ||
    exec !== "exec"
  ) {
    return undefined;
  }
  const values: Record<string, string> = {};
  for (const [index, flag] of SESSION_FLAGS.entries()) {
    const value = rest[index * 2 + 1];
    if (
      rest[index * 2] !== flag ||
      value === undefined ||
      value.startsWith("--")
    ) {
      return undefined;
    }
    values[flag] = value;
  }
  const operand = rest.slice(SESSION_FLAGS.length * 2);
  const name = values["--name"];
  return operand.length === 1 && name !== undefined
    ? { name, operand: operand[0] ?? "" }
    : undefined;
}

export function sessionNameOf(argv: readonly string[]): string | undefined {
  const session = sessionOf(argv);
  if (session === undefined) {
    return undefined;
  }
  const path = BRIEF_POINTER.exec(session.operand)?.[1];
  return path !== undefined && path.endsWith(`/.kore/brief/${session.name}.md`)
    ? session.name
    : undefined;
}

export function inlineBriefOf(
  argv: readonly string[] | undefined,
): InlineBrief | undefined {
  if (argv === undefined || argv.includes(HELD)) {
    return undefined;
  }
  const session = sessionOf(argv);
  if (
    session === undefined ||
    session.operand === "" ||
    BRIEF_POINTER.test(session.operand)
  ) {
    return undefined;
  }
  return { name: session.name, brief: session.operand, argv: [...argv] };
}
