import type { AppImageService } from "./app-image-lock.js";

export interface RecordComponents {
  file: string;
  declaresFrontend: boolean;
}

export function componentRefusal(
  service: string,
  record: RecordComponents,
  entry: AppImageService,
): string | undefined {
  const hasFrontend = entry.components.frontend !== undefined;
  if (record.declaresFrontend && !hasFrontend) {
    return `app image lock of ${service} has no frontend digest, but its Service record ${record.file} needs a frontend, because it has no spec.components block or names frontend in it. To fix: if the service has no frontend, name only bff in spec.components in ${record.file}, then rerun images lock with --source <folder>; if it has one, rerun images lock with --source <folder> and the frontend digest the platform workflow pushed`;
  }
  if (!record.declaresFrontend && hasFrontend) {
    return `app image lock of ${service} has a frontend digest, but its Service record ${record.file} names bff and no frontend. To fix: remove --frontend and rerun images lock with --source <folder>; or, if the service has a frontend, add frontend to spec.components in ${record.file} first`;
  }
  return undefined;
}
