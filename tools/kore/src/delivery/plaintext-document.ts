// The plaintext findings a file's own text holds by its shape: a private-key header, an encrypted
// SOPS value, and a SOPS document's metadata. A pure function of one file's text; the scan
// (plaintext-scan.ts) calls it once per tracked file. A finding never carries the value.

/** One finding: the file, the line, and the rule that found it. The value is never part of it. */
export interface Finding {
  path: string;
  line: number;
  rule: string;
}

const PRIVATE_KEY = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY( BLOCK)?-----/;
const SOPS_ENCRYPTED = /\bENC\[[A-Z0-9_]+,/;
const TOP_LEVEL_SOPS = /^sops:\s*$/;
const TOP_LEVEL_KEY = /^[^\s#]/;
const SOPS_METADATA = /^\s+(mac|lastmodified):/;

/** The findings a file's text holds by its own shape: private-key headers and SOPS documents. */
export function detectDocument(path: string, text: string): Finding[] {
  const findings: Finding[] = [];
  let sopsLine: number | undefined;
  let inSops = false;
  let sopsMetadata = false;
  text.split("\n").forEach((line, index) => {
    const number = index + 1;
    if (PRIVATE_KEY.test(line)) {
      findings.push({ path, line: number, rule: "private-key" });
    }
    if (SOPS_ENCRYPTED.test(line)) {
      findings.push({ path, line: number, rule: "sops-encrypted-value" });
    }
    if (TOP_LEVEL_SOPS.test(line)) {
      sopsLine = number;
      inSops = true;
    } else if (TOP_LEVEL_KEY.test(line)) {
      inSops = false;
    } else if (inSops && SOPS_METADATA.test(line)) {
      sopsMetadata = true;
    }
  });
  if (sopsLine !== undefined && sopsMetadata) {
    findings.push({ path, line: sopsLine, rule: "sops-document" });
  }
  return findings.sort(byLineThenRule);
}

function byLineThenRule(a: Finding, b: Finding): number {
  if (a.line !== b.line) {
    return a.line - b.line;
  }
  if (a.rule === b.rule) {
    return 0;
  }
  return a.rule < b.rule ? -1 : 1;
}
