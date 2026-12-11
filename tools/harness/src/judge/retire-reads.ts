import {
  FLAG_MANIFEST,
  outcomeFields,
  parseManifest,
  type ManifestEntry,
  type OutcomeRecords,
} from "../flag/index.js";
import { outcomeSection, type IdeaRecord } from "../idea/index.js";
import { headOutcomes } from "./activation-outcomes.js";
import { JudgeError } from "./errors.js";
import type { Api } from "./manifest-source.js";
import { featuresOf } from "./overlay-features.js";
import { LOCAL_OVERLAY } from "./retire-precheck.js";

const RAW = ["api", "-H", "Accept: application/vnd.github.raw"] as const;

export interface BaseRules {
  features: Record<string, unknown>;
  entries: ManifestEntry[];
}

export async function readBaseRules(
  api: Api,
  repo: string,
  base: string,
): Promise<BaseRules> {
  const overlay = await api([
    ...RAW,
    `repos/${repo}/contents/${LOCAL_OVERLAY}?ref=${base}`,
  ]);
  const features = featuresOf(overlay);
  if (features === null) {
    throw new JudgeError(
      `Cannot read the features of ${LOCAL_OVERLAY} at the base commit, so the retirement cannot be checked. Check that the file parses and has a features map, then rerun the precheck.`,
    );
  }
  const catalog = await api([
    ...RAW,
    `repos/${repo}/contents/${FLAG_MANIFEST}?ref=${base}`,
  ]);
  return { features, entries: parseManifest(catalog) };
}

export interface HeadRecords {
  records: OutcomeRecords;
  fields: Map<string, string>[];
}

export async function readHeadRecords(
  api: Api,
  repo: string,
  head: string,
): Promise<HeadRecords> {
  const source = headOutcomes(api, repo, head);
  const listed = await source.list();
  const fields = await Promise.all(
    listed.map(async (record) => {
      const section = outcomeSection(await source.source(record));
      return section === undefined
        ? new Map<string, string>()
        : outcomeFields(section);
    }),
  );
  return {
    records: {
      list: async (): Promise<IdeaRecord[]> => listed,
      source: (record) => source.source(record),
    },
    fields,
  };
}
