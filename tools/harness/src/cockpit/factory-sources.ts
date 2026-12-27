import type { Terminal } from "../terminal/index.js";

const NAMED_HOST = "kore-agent-runner";
const WAITING_LABEL = "ready-for-human";
const ITEM_URL =
  /^https:\/\/github\.com\/corekraft\/kore\/(?:issues|pull)\/([1-9]\d*)$/;
const TEXT_LIMIT = 80;
const WAITING_LIMIT = 10;
const HOST_LIMIT = 4;

export interface WaitingItem {
  title: string;
  url: string;
  state: string;
  labels: { nodes: { name: string }[] };
}

function numberOf({ url }: WaitingItem): number {
  return Number(ITEM_URL.exec(url)?.[1]);
}

function isAllowed(item: WaitingItem): boolean {
  return (
    ITEM_URL.test(item.url) &&
    item.state === "OPEN" &&
    item.labels.nodes.some((label) => label.name === WAITING_LABEL)
  );
}

export function waitingOf(items: readonly WaitingItem[]) {
  const other = items.findIndex((item) => !isAllowed(item));
  if (other >= 0) {
    return `Waiting item ${other + 1} is not an open issue or pull request of corekraft/kore with the label \`${WAITING_LABEL}\`, so no record is built. The factory record takes a waiting item from no other source. List the allowed items with \`gh issue list --repo corekraft/kore --label ${WAITING_LABEL}\` and \`gh pr list --repo corekraft/kore --label ${WAITING_LABEL}\`.`;
  }
  const shown = items
    .toSorted((a, b) => numberOf(a) - numberOf(b))
    .slice(0, WAITING_LIMIT);
  return {
    owner: shown.map(({ title, url }) => ({
      text: Array.from(title).slice(0, TEXT_LIMIT).join(""),
      url,
    })),
    titles: shown.map((each) => each.title),
  };
}

export interface HostRow {
  host: string;
  live: number;
  working: number;
}

function sumOf(host: string, rows: readonly HostRow[]): HostRow {
  return {
    host,
    live: rows.reduce((sum, each) => sum + each.live, 0),
    working: rows.reduce((sum, each) => sum + each.working, 0),
  };
}

function countsOf(terminals: readonly Terminal[], localHost: string) {
  const counts = new Map<string, HostRow>();
  for (const { id, state, status } of terminals) {
    if (state !== "live") {
      continue;
    }
    const slash = id.indexOf("/");
    const host = slash < 0 ? localHost : id.slice(0, slash);
    const row = counts.get(host) ?? { host, live: 0, working: 0 };
    row.live += 1;
    row.working += status === "working" ? 1 : 0;
    counts.set(host, row);
  }
  return counts;
}

export function hostRowsOf(
  terminals: readonly Terminal[],
  localHost: string,
): HostRow[] {
  const counts = countsOf(terminals, localHost);
  const named = counts.get(NAMED_HOST);
  const others = [...counts.values()]
    .filter((each) => each !== named)
    .sort((a, b) => a.host.localeCompare(b.host))
    .map((each, i) => ({ ...each, host: `other-${i + 1}` }));
  const rows = named === undefined ? others : [named, ...others];
  if (rows.length <= HOST_LIMIT) {
    return rows;
  }
  const shown = HOST_LIMIT - 1;
  return [...rows.slice(0, shown), sumOf("other-rest", rows.slice(shown))];
}
