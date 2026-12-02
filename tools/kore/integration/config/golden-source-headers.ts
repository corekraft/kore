export function withoutSourceHeaders(rendered: string): string {
  return rendered.replace(/^# Source: .*\n/gm, "");
}
