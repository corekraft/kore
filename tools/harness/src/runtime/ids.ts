import { randomUUID } from "node:crypto";

export interface IdSource {
  next(): string;
}

export const systemIds: IdSource = {
  next: () => randomUUID(),
};
