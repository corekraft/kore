import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { parseRecord } from "./yaml-record.js";

const servicesDirectory = new URL(
  "../../../../infra/services/",
  import.meta.url,
);

test.each(
  readdirSync(servicesDirectory).filter((entry) => entry.endsWith(".yaml")),
)(
  "the real Service record %s parses to the same object as JSON.parse",
  async (entry) => {
    const text = readFileSync(new URL(entry, servicesDirectory), "utf8");
    expect(await parseRecord(entry, text)).toEqual(JSON.parse(text));
  },
);
