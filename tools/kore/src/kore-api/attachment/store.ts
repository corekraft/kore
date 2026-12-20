import { attachmentKey, type AttachmentRecord } from "./record.js";

export interface RecordStore {
  get(key: string): Promise<AttachmentRecord | undefined>;
  put(record: AttachmentRecord): Promise<void>;
  list(): Promise<AttachmentRecord[]>;
}

export function memoryStore(): RecordStore {
  const records = new Map<string, AttachmentRecord>();
  return {
    async get(key) {
      return records.get(key);
    },
    async put(record) {
      records.set(attachmentKey(record), record);
    },
    async list() {
      return [...records.values()];
    },
  };
}
