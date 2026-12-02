export type StdinStream = AsyncIterable<Uint8Array> & { isTTY?: boolean };

export async function readStdin(stream: StdinStream): Promise<string> {
  if (stream.isTTY === true) {
    return "";
  }
  const parts: Buffer[] = [];
  for await (const chunk of stream) {
    parts.push(Buffer.from(chunk));
  }
  return Buffer.concat(parts).toString("utf8");
}
