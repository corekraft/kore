import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const PLACEHOLDER_RECIPIENT = "AGE-RECIPIENT-MUST-BE-CONFIGURED";
const AGE_RECIPIENT = /^age1[023456789acdefghjklmnpqrstuvwxyz]{58}$/;

function unquote(value: string): string {
  return value
    .replace(/\s+#.*$/, "")
    .trim()
    .replace(/^(["'])(.*)\1$/, "$2");
}

function findRecipients(text: string, name: string): string | undefined {
  let inRule = false;
  let matches = false;
  for (const line of text.split("\n")) {
    const rule = line.match(/^\s*-\s+path_regex:\s*(.*)$/);
    if (rule) {
      inRule = true;
      matches = (rule[1] ?? "").includes(`environments/${name}/`);
      continue;
    }
    const age = line.match(/^\s+age:\s*(.*)$/);
    if (inRule && matches && age) {
      return unquote(age[1] ?? "");
    }
  }
  return undefined;
}

export function isAgeRecipient(value: string): boolean {
  return AGE_RECIPIENT.test(value);
}

export function environmentRecipients(
  text: string,
  name: string,
): string[] | undefined {
  const value = findRecipients(text, name);
  return value === undefined
    ? undefined
    : value.split(",").map((entry) => entry.trim());
}

export async function loadSopsRecipients(
  root: string,
  name: string,
): Promise<string[] | undefined> {
  let text: string;
  try {
    text = await readFile(join(root, ".sops.yaml"), "utf8");
  } catch (error) {
    if (isMissingFile(error)) {
      return undefined;
    }
    throw new Error(
      `cannot read .sops.yaml for the age recipients: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  return environmentRecipients(text, name);
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
