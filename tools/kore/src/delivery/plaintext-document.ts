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
