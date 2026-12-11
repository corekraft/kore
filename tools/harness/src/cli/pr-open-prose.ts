const FENCE = /^\s*(```|~~~)/;

export function proseOf(body: string): string[] {
  const prose: string[] = [];
  let fence: string | undefined;
  for (const line of body.split("\n")) {
    const opener = FENCE.exec(line)?.[1];
    if (fence !== undefined) {
      if (opener === fence) {
        fence = undefined;
      }
    } else if (opener !== undefined) {
      fence = opener;
    } else {
      prose.push(line);
    }
  }
  return prose;
}
