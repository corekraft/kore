const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/;
const UPCOMING_STEPS = 3;

export interface ListItem {
  heading: string;
  text: string;
}
export interface StepCount {
  step: string;
  count: number;
}
export interface NextStep {
  step: string;
  text: string;
}

function planNumber(name: string): number {
  return Number.parseInt(name, 10);
}

export function planStatus(markdown: string): string | undefined {
  const frontmatter = FRONTMATTER.exec(markdown)?.[1];
  return frontmatter === undefined
    ? undefined
    : /^status: *(\S*) *$/m.exec(frontmatter)?.[1];
}

export interface ItemSpan extends ListItem {
  line: number;
  end: number;
}

export function listItemSpans(markdown: string): ItemSpan[] {
  const items: ItemSpan[] = [];
  let heading = "";
  let current: ItemSpan | null = null;
  for (const [index, line] of markdown.split("\n").entries()) {
    if (line.startsWith("## ")) {
      heading = line.slice(3).trim();
    }
    if (line.startsWith("- ")) {
      current = { heading, text: line.trim(), line: index, end: index + 1 };
      items.push(current);
    } else if (current && /^\s+\S/.test(line)) {
      current.text += ` ${line.trim()}`;
      current.end = index + 1;
    } else {
      current = null;
    }
  }
  return items;
}

export function listItems(markdown: string): ListItem[] {
  return listItemSpans(markdown).map(({ heading, text }) => ({
    heading,
    text,
  }));
}

export function openItems(markdown: string): string[] {
  return listItems(markdown)
    .filter((item) => item.text.startsWith("- [ ]"))
    .map((item) => `${item.heading}: ${item.text}`);
}

function openSteps(markdown: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of listItems(markdown)) {
    if (!item.text.startsWith("- [ ]")) {
      continue;
    }
    counts.set(item.heading, (counts.get(item.heading) ?? 0) + 1);
  }
  return counts;
}

export function openCounts(markdown: string): StepCount[] {
  return [...openSteps(markdown)].map(([heading, count]) => ({
    step: heading.split(":")[0] ?? heading,
    count,
  }));
}

export interface NextBlock extends NextStep {
  line: number;
  end: number;
}

const FENCE = /^\s*(```|~~~)/;
const LIST_MARKER = /^\s*([-*+]|\d+\.)\s/;

export function nextBlocks(markdown: string): NextBlock[] {
  const lines = markdown.split("\n");
  const blocks: NextBlock[] = [];
  let heading = "";
  let fenced = false;
  let open: NextBlock | null = null;
  for (const [index, line] of lines.entries()) {
    const fence = FENCE.test(line);
    const stops =
      fence || !line.trim() || line.startsWith("#") || LIST_MARKER.test(line);
    if (open && !fenced && !stops) {
      open.text += ` ${line.trim()}`;
      open.end = index + 1;
      continue;
    }
    open = null;
    if (fence) {
      fenced = !fenced;
    } else if (!fenced && line.startsWith("## ")) {
      heading = line.slice(3).trim();
    } else if (!fenced && line.startsWith("Next:")) {
      open = {
        step: heading,
        text: line.slice(5).trim(),
        line: index,
        end: index + 1,
      };
      blocks.push(open);
    }
  }
  return blocks;
}

export function nextStep(markdown: string): NextStep | null {
  const first = nextBlocks(markdown)[0];
  return first ? { step: first.step, text: first.text } : null;
}

export function upcomingSteps(markdown: string): string[] {
  const open = [...openSteps(markdown).keys()];
  const current = nextStep(markdown)?.step ?? open[0];
  const headings = markdown
    .split("\n")
    .filter((line) => line.startsWith("## "))
    .map((line) => line.slice(3).trim());
  const after = headings.slice(headings.indexOf(current ?? "") + 1);
  return after
    .filter((heading) => open.includes(heading))
    .slice(0, UPCOMING_STEPS);
}

export function activePlans(plans: Record<string, string>): string[] {
  const active: string[] = [];
  let legacy: string | undefined;
  const byNumber = Object.keys(plans).sort(
    (a, b) => planNumber(b) - planNumber(a),
  );
  for (const name of byNumber) {
    const markdown = plans[name] ?? "";
    if (!FRONTMATTER.test(markdown)) {
      if (legacy === undefined && openItems(markdown).length > 0) {
        legacy = name;
      }
    } else if (planStatus(markdown) === "active") {
      active.push(name);
    }
  }
  if (legacy !== undefined) {
    active.push(legacy);
  }
  return active.sort((a, b) => planNumber(b) - planNumber(a));
}
