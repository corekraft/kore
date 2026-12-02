import type { Runner } from "../runtime/index.js";
import { AdrError, DOMAINS } from "./layout.js";

export const CHARTER_REF = "origin/main";

const SLUG = /^[a-z][a-z0-9-]*$/;

export function domainSlug(value: string): string {
  if (!SLUG.test(value)) {
    throw new AdrError(
      `"${value}" is not a domain slug; pass one from ${DOMAINS}/context-map.md, such as cli.`,
    );
  }
  return value;
}

export async function charterOnMain(
  runner: Pick<Runner, "run">,
  root: string,
  slug: string,
): Promise<boolean> {
  const result = await runner.run(
    "git",
    ["cat-file", "-e", `${CHARTER_REF}:${DOMAINS}/${slug}/CHARTER.md`],
    { cwd: root },
  );
  return result.code === 0;
}
