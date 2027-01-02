const fullCommit = /^[0-9a-f]{40}$/;

export function readSharedVersion(
  environmentName: string,
  environment: Readonly<Record<string, unknown>>,
): string | undefined {
  const value = environment.sharedVersion;
  if (value === undefined || value === "") {
    return undefined;
  }
  if (typeof value === "string" && fullCommit.test(value)) {
    return value;
  }
  throw new Error(
    `sharedVersion in infra/environments/${environmentName}/environment.yaml is ${JSON.stringify(value)}, which is not a full 40-character lowercase commit. Set sharedVersion to the full commit from \`git rev-parse origin/main\`, or remove the key to keep today's behavior.`,
  );
}
