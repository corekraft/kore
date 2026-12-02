import { adrLookup } from "./adr-status.js";
import type { Finding } from "./markdown.js";
import { VISION, VISION_HTML, VisionCheck } from "./vision-check.js";

export function visionProblems(
  files: readonly string[],
  read: (path: string) => string | null,
): Finding[] {
  const text = files.includes(VISION) ? read(VISION) : null;
  const html = files.includes(VISION_HTML) ? read(VISION_HTML) : null;
  return text === null
    ? []
    : new VisionCheck(adrLookup(files, read)).check(text, html);
}
