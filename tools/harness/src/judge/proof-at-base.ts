const EVIDENCE = /^## Evidence\s*$/;
const HEADING = /^## /;
const PROVES = / exits \d+ at the merge base .*, so it proves the change\.$/;

function evidenceOf(body: string): string[] {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const at = lines.findIndex((line) => EVIDENCE.test(line));
  if (at < 0) {
    return [];
  }
  const rest = lines.slice(at + 1);
  const end = rest.findIndex((line) => HEADING.test(line));
  return end < 0 ? rest : rest.slice(0, end);
}

export function provesAtBase(body: string, head: string): boolean {
  const section = evidenceOf(body);
  return (
    section.includes(`Head: \`${head}\``) &&
    section.some((line) => PROVES.test(line))
  );
}
