export type Exec = (
  file: string,
  args: readonly string[],
  options: { maxBuffer: number },
) => Promise<{ stdout: string }>;

export async function auditLines(
  exec: Exec,
  container: string,
  auditPath: string,
): Promise<string[]> {
  try {
    const { stdout } = await exec(
      "docker",
      ["exec", container, "cat", auditPath],
      { maxBuffer: 64 * 1024 * 1024 },
    );
    return stdout.split("\n").filter(Boolean);
  } catch (error) {
    if (isMissingAuditFile(error, auditPath)) {
      return [];
    }
    throw error;
  }
}

function isMissingAuditFile(error: unknown, auditPath: string): boolean {
  const raw = (error as { stderr?: unknown }).stderr;
  const stderr = typeof raw === "string" ? raw : "";
  return (
    stderr.includes(auditPath) && stderr.includes("No such file or directory")
  );
}
