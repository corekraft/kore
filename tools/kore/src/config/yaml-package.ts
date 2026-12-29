import type * as Yaml from "yaml";

export async function loadYaml(refusal: string): Promise<typeof Yaml> {
  try {
    return await import("yaml");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ERR_MODULE_NOT_FOUND") {
      throw new Error(refusal);
    }
    throw error;
  }
}
