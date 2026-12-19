import { attachmentKey, type AttachmentRecord } from "./record.js";

export interface RecordStore {
  get(key: string): AttachmentRecord | undefined;
  put(record: AttachmentRecord): void;
  list(): AttachmentRecord[];
}

export function memoryStore(): RecordStore {
  const records = new Map<string, AttachmentRecord>();
  return {
    get(key) {
      return records.get(key);
    },
    put(record) {
      records.set(attachmentKey(record), record);
    },
    list() {
      return [...records.values()];
    },
  };
}
