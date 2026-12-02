// The domain an ADR is written into: its slug, and whether that domain's charter is on the main ref. Git runs through the injected runner.
// ADR: 0193

import type { Runner } from "../runtime/index.js";
import { AdrError, DOMAINS } from "./layout.js";

/** The ref a domain's charter must be on before an ADR is written into its folder. */
export const CHARTER_REF = "origin/main";

const SLUG = /^[a-z][a-z0-9-]*$/;

/** The slug unchanged when it names a domain, else a refusal that says what to pass. */
export function domainSlug(value: string): string {
  if (!SLUG.test(value)) {
    throw new AdrError(
      `"${value}" is not a domain slug; pass one from ${DOMAINS}/context-map.md, such as cli.`,
    );
  }
  return value;
}

/** True when git finds the domain's charter in CHARTER_REF; any other exit means it is not there. */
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
