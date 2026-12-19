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

export interface AsyncRecordStore {
  get(key: string): Promise<AttachmentRecord | undefined>;
  put(record: AttachmentRecord): Promise<void>;
  list(): Promise<AttachmentRecord[]>;
}

export function memoryAsyncStore(): AsyncRecordStore {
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

export function asyncOf(store: RecordStore): AsyncRecordStore {
  return {
    async get(key) {
      return store.get(key);
    },
    async put(record) {
      store.put(record);
    },
    async list() {
      return store.list();
    },
  };
}
