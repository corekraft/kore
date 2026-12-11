import type { IdeaRecord } from "../idea/index.js";

export interface OutcomeRecords {
  list(): Promise<IdeaRecord[]>;
  source(record: IdeaRecord): Promise<string>;
}
