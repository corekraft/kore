export async function publishedAddress(
  run: (args: string[]) => Promise<{ stdout: string }>,
  service: string,
  port: number,
  hint: string,
) {
  const answer = await run(["port", service, String(port)]).catch((error: unknown) => {
    const cause = error instanceof Error ? error.message : String(error);
    throw new Error(`No port of ${service} is published: ${cause}. ${hint}`);
  });
  const published = answer.stdout.trim();
  const found = /:(\d+)$/.exec(published)?.[1];
  if (found === undefined) {
    throw new Error(
      `Compose printed "${published}" for the port of ${service}. ${hint}`,
    );
  }
  return `http://127.0.0.1:${found}`;
}
