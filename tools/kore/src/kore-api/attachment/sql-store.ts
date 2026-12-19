import { attachmentKey, type AttachmentRecord } from "./record.js";
import type { AsyncRecordStore } from "./store.js";

export interface SqlRow {
  record: string;
}

export interface SqlClient {
  query(text: string, params: readonly string[]): Promise<SqlRow[]>;
}

export const attachmentSchemaSql = `CREATE TABLE IF NOT EXISTS attachment_records (
  key text PRIMARY KEY,
  member text NOT NULL,
  environment text NOT NULL,
  product text NOT NULL,
  state text NOT NULL,
  record text NOT NULL
)`;

const upsertSql = `INSERT INTO attachment_records (key, member, environment, product, state, record)
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (key) DO UPDATE SET
  member = EXCLUDED.member,
  environment = EXCLUDED.environment,
  product = EXCLUDED.product,
  state = EXCLUDED.state,
  record = EXCLUDED.record`;

const selectByKeySql = `SELECT record FROM attachment_records WHERE key = $1`;

const selectAllSql = `SELECT record FROM attachment_records`;

function parseRecord(row: SqlRow): AttachmentRecord {
  return JSON.parse(row.record) as AttachmentRecord;
}

export function sqlRecordStore(client: SqlClient): AsyncRecordStore {
  return {
    async get(key) {
      const [row] = await client.query(selectByKeySql, [key]);
      return row === undefined ? undefined : parseRecord(row);
    },
    async put(record) {
      await client.query(upsertSql, [
        attachmentKey(record),
        record.member,
        record.environment,
        record.product,
        record.state,
        JSON.stringify(record),
      ]);
    },
    async list() {
      const rows = await client.query(selectAllSql, []);
      return rows.map(parseRecord);
    },
  };
}
