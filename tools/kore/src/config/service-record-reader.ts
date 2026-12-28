import { readdir } from "node:fs/promises";
import { join } from "node:path";

export const serviceRegistrationsDirectory = "infra/services";

const recordSuffix = ".yaml";

export interface ServiceRecordText {
  file: string;
  text: string;
}

function serviceRecordFolders(_environment?: string): readonly string[] {
  return [serviceRegistrationsDirectory];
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
  for (const file of serviceRecordPaths(environment, name)) {
    const text = await read(file);
    if (text !== undefined) {
      return { file, text };
    }
  }
  return undefined;
}

export async function recordFolderFiles(
  root: string,
  folder: string,
): Promise<string[]> {
  return (await readdir(join(root, folder))).map(
    (entry) => `${folder}/${entry}`,
  );
}
