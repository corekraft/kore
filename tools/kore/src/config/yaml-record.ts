const missingPackage =
  "Cannot read a Service record: the package yaml is not installed. The kore-backup image ships no node_modules, so it must not read a Service record. Elsewhere, run npm ci in tools/kore, then run the command again.";

const recordOptions = {
  schema: "core",
  uniqueKeys: true,
  maxAliasCount: 0,
} as const;

async function yamlParse(): Promise<
  (text: string, options: typeof recordOptions) => unknown
> {
  try {
    return (await import("yaml")).parse;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ERR_MODULE_NOT_FOUND") {
      throw new Error(missingPackage);
    }
    throw error;
  }
}

export async function parseRecord(
  file: string,
  text: string,
): Promise<unknown> {
  const parse = await yamlParse();
  try {
    return parse(text, recordOptions);
  } catch (error) {
    throw new Error(
      `${file}: a registration must be valid YAML, in block or flow style: ${String(error)}`,
    );
  }
}
