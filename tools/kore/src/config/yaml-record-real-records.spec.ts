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
  "the real Service record %s is a Service named by its file and round-trips through JSON",
  async (entry) => {
    const text = readFileSync(new URL(entry, servicesDirectory), "utf8");
    const object = await parseRecord(entry, text);
    expect(object).toMatchObject({
      kind: "Service",
      metadata: { name: entry.replace(/\.yaml$/u, "") },
    });
    expect(await parseRecord(entry, text)).toEqual(
      await parseRecord(entry, JSON.stringify(object)),
    );
  },
);
