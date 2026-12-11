import { IDEA_FILE, parseIdea, type IdeaRecord } from "../idea/index.js";
import type { OutcomeRecords } from "../flag/index.js";
import type { Api } from "./manifest-source.js";

const RAW = ["api", "-H", "Accept: application/vnd.github.raw"] as const;
const DIR = "docs/ideas";

export function headOutcomes(
  api: Api,
  repo: string,
  head: string,
): OutcomeRecords {
  const texts = new Map<string, string>();
  return {
    async list(): Promise<IdeaRecord[]> {
      const listing = await api([
        "api",
        `repos/${repo}/contents/${DIR}?ref=${head}`,
        "--jq",
        '.[] | select(.type == "file") | .name',
      ]);
      const names = listing.split("\n").filter((name) => IDEA_FILE.test(name));
      return Promise.all(
        names.map(async (name) => {
          const path = `${DIR}/${name}`;
          const text = await api([
            ...RAW,
            `repos/${repo}/contents/${path}?ref=${head}`,
          ]);
          texts.set(path, text);
          return parseIdea(path, text);
        }),
      );
    },
    async source(record: IdeaRecord): Promise<string> {
      const text = texts.get(record.path);
      if (text === undefined) {
        throw new Error(`${record.path} was not listed at the head`);
      }
      return text;
    },
  };
}
