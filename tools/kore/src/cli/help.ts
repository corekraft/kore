export function helpText(argv: readonly string[], usage: string): string {
  const command = argv[0];
  if (command === undefined || command.startsWith("-")) {
    return usage;
  }
  const prefix = `  kore ${command} `;
  const lines = usage.split("\n").filter((line) => line.startsWith(prefix));
  return lines.length === 0 ? usage : lines.join("\n");
}

export function asksForHelp(argv: readonly string[]): boolean {
  return argv.includes("--help") || argv.includes("-h");
}
