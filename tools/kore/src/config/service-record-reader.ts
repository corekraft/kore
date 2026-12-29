import { readdir } from "node:fs/promises";
import { join } from "node:path";

export const serviceRegistrationsDirectory = "infra/services";

const recordSuffix = ".yaml";
const environmentsWithRecordsFolder: readonly string[] = ["local", "nonprod"];

export interface ServiceRecordText {
  file: string;
  text: string;
}

export function environmentRecordsFolder(
  environment: string,
): string | undefined {
  return environmentsWithRecordsFolder.includes(environment)
    ? `infra/environments/${environment}/records`
    : undefined;
}

function serviceRecordFolders(environment?: string): readonly string[] {
  const folder =
    environment === undefined
      ? undefined
      : environmentRecordsFolder(environment);
  return folder === undefined
    ? [serviceRegistrationsDirectory]
    : [serviceRegistrationsDirectory, folder];
}

export function serviceRecordPaths(
  environment: string | undefined,
  name: string,
): string[] {
  return serviceRecordFolders(environment).map(
    (folder) => `${folder}/${name}${recordSuffix}`,
  );
}

export async function serviceRecordFiles(
  filesIn: (folder: string) => Promise<string[]>,
  environment?: string,
): Promise<string[]> {
  const files: string[] = [];
  for (const folder of serviceRecordFolders(environment)) {
    const records = (await filesIn(folder)).filter((file) =>
      file.endsWith(recordSuffix),
    );
    files.push(...records.sort());
  }
  return files;
}

export function serviceRecordFilesIn(
  root: string,
  environment?: string,
): Promise<string[]> {
  return serviceRecordFiles(async (folder) => {
    try {
      return await recordFolderFiles(root, folder);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return [];
      }
      throw error;
    }
  }, environment);
}

export async function readServiceRecord(
  environment: string | undefined,
  name: string,
  read: (file: string) => Promise<string | undefined>,
): Promise<ServiceRecordText | undefined> {
  const found: ServiceRecordText[] = [];
  for (const file of serviceRecordPaths(environment, name)) {
    const text = await read(file);
    if (text !== undefined) {
      found.push({ file, text });
    }
  }
  const [first, second] = found;
  if (first !== undefined && second !== undefined) {
    throw new Error(
      `${first.file} and ${second.file} both name the Service ${name}. Keep one record and delete the other, so that each Service has one record.`,
    );
  }
  return first;
}

export async function recordFolderFiles(
  root: string,
  folder: string,
): Promise<string[]> {
  return (await readdir(join(root, folder))).map(
    (entry) => `${folder}/${entry}`,
  );
}
