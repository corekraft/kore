export const WARN_ABOVE_BYTES = 48 * 1024;

export function sizeLinesOf(body: string): string[] {
  const bytes = new TextEncoder().encode(body).length;
  const lines = [`The post body is ${bytes} bytes.\n`];
  if (bytes > WARN_ABOVE_BYTES) {
    lines.push(
      `The post body is over the 48 KiB warning limit of ${WARN_ABOVE_BYTES} bytes. Split the post per service before the ingest route refuses a body over 64 KiB.\n`,
    );
  }
  return lines;
}
