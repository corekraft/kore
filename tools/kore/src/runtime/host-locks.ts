import { homedir } from "node:os";
import { isAbsolute } from "node:path";

export function hostRoot(): string {
  const given = process.env.KORE_HOST_ROOT;
  const root = given === undefined || given === "" ? homedir() : given;
  if (!isAbsolute(root)) {
    throw new Error(
      `KORE_HOST_ROOT must be an absolute path, got "${root}"; a relative root would put the locks back per worktree. Set it to an absolute directory or unset it`,
    );
  }
  return root;
}

export function lockScope(environment: {
  name: string;
  k3d?: { clusterName: string } | undefined;
}): string {
  return environment.k3d?.clusterName ?? environment.name;
}
