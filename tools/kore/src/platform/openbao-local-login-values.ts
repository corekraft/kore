import { installValues } from "./openbao-local-login-names.js";

export async function refuseMissingValues(
  root: string,
  exists: (path: string) => Promise<boolean>,
): Promise<void> {
  for (const file of installValues) {
    if (!(await exists(`${root}/${file}`))) {
      throw new Error(
        `The values file ${file} is missing from ${root}, so the OpenBao release would install without it. Check out the commit that adds the file, then run the proof again.`,
      );
    }
  }
}
