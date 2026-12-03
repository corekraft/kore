function commentTotal(output: string): number {
  for (const line of output.split("\n").reverse()) {
    try {
      const report: unknown = JSON.parse(line);
      if (typeof report === "object" && report !== null && "total" in report) {
        return typeof report.total === "number" ? report.total : 0;
      }
    } catch {
      continue;
    }
  }
  return 0;
}

export function commentFailure(
  filePath: string,
  command: string,
  output: string,
  details: string,
): string {
  if (commentTotal(output) > 0) {
    return `${filePath} carries a comment. Code and config carry no comments; remove it.\n${details}`;
  }
  return `lint:comments failed on ${filePath} without a comment report. Run \`${command}\` to see why.\n${details}`;
}
