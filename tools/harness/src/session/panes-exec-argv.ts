const HARNESS_BUNDLE = /(^|[\\/])harness\.mjs$/;
const SESSION_FLAGS = ["--role", "--model", "--effort", "--name"];
const BRIEF_POINTER =
  /^Your brief is longer than one command line can carry, so it is in (.+)\. Read that file in full and do the work it describes\.$/;

export function sessionNameOf(argv: readonly string[]): string | undefined {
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
  const path = BRIEF_POINTER.exec(operand[0] ?? "")?.[1];
  const name = values["--name"];
  return operand.length === 1 &&
    path !== undefined &&
    name !== undefined &&
    path.endsWith(`/.kore/brief/${name}.md`)
    ? name
    : undefined;
}
