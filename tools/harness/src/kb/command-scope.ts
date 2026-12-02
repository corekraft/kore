import { ADR } from "./adr-pattern.js";
import { frontmatter, proseLines } from "./markdown.js";

const PLAN = /^infra\/plans\/[^/]+\.md$/;
const HISTORY = /^docs\/(?:ideas|retros)\//;
const STEP = /^#{2,3}\s+Step\s+\d/;
const HEADING = /^(#{1,6})\s/;
const OPEN_BOX = /^\s*[-*] \[ \]/;

function openStepLines(text: string): Set<number> {
  const open = new Set<number>();
  let lines: number[] = [];
  let level = 0;
  let unchecked = false;
  const close = () => {
    if (unchecked) {
      lines.forEach((line) => open.add(line));
    }
    lines = [];
    level = 0;
    unchecked = false;
  };
  for (const { line, text: prose } of proseLines(text)) {
    const heading = HEADING.exec(prose);
    if (heading) {
      if (level > 0 && (heading[1]?.length ?? 0) <= level) {
        close();
      }
      if (STEP.test(prose)) {
        level = heading[1]?.length ?? 0;
        lines = [line];
      }
      continue;
    }
    if (level > 0) {
      lines.push(line);
      unchecked = unchecked || OPEN_BOX.test(prose);
    }
  }
  close();
  return open;
}

export function checkedLines(
  file: string,
  text: string,
): (line: number) => boolean {
  if (HISTORY.test(file)) {
    return () => false;
  }
  if (PLAN.test(file)) {
    const open = openStepLines(text);
    return (line) => open.has(line);
  }
  if (
    ADR.test(file) &&
    frontmatter(file, text)?.keys.get("status")?.value === "superseded"
  ) {
    return () => false;
  }
  return () => true;
}
