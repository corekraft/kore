import type { HelpView } from "./view.js";

export function renderJson(view: HelpView): string {
  return `${JSON.stringify(view)}\n`;
}
