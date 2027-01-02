import { randomBytes } from "node:crypto";

export const runNamePattern = /^lanes-proof-[0-9a-f]{12}-[0-9a-f]{6}$/;

export const newRunName = (commit: string) =>
  `lanes-proof-${commit.slice(0, 12)}-${randomBytes(3).toString("hex")}`;
