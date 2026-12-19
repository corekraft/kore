export interface ReleaseFileReader {
  read(digest: string, path: string): Promise<string | undefined>;
}

const FLAGS_PATH = "flags.yaml";

export async function flagsYamlOf(
  reader: ReleaseFileReader,
  digest: string,
): Promise<string> {
  const text = await reader.read(digest, FLAGS_PATH);
  if (text === undefined) {
    throw new Error(
      "The release has no flags.yaml. Add flags.yaml to the app and release again.",
    );
  }
  return text;
}
