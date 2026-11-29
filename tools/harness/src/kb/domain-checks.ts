// The domain checks kb-check runs over the domain documents. None runs yet: a later check (ownership, content, status) adds itself to DOMAIN_CHECKS, so the findings core never changes.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import type { TreeDeps } from "./findings.js";
import {
  readDomainDocuments,
  type DomainDocuments,
} from "./domain-documents.js";
import type { Finding } from "./markdown.js";

/** One domain check: the findings it reports over the parsed domain documents. */
export type DomainCheck = (documents: DomainDocuments) => Finding[];

/** The checks kb-check runs. Empty until a check lands, so domain documents add no finding. */
const DOMAIN_CHECKS: readonly DomainCheck[] = [];

/** The findings of every domain check; the documents are parsed only when a check reads them. */
export function domainFindings(deps: TreeDeps): Finding[] {
  return DOMAIN_CHECKS.flatMap((check) => check(readDomainDocuments(deps)));
}
