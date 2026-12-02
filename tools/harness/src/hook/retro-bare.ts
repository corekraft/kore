export type BareSend = "gh" | "herdr";

const SEPARATOR = /&&|\|\||[;|&\n]/;
const ASSIGNMENT = /^(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)+/;
const FIELD_FLAGS = new Set(["-f", "-F", "--field", "--raw-field", "--input"]);

function apiWrites(segment: string, tokens: readonly string[]): boolean {
  if (/\baddComment\b/.test(segment)) {
    return true;
  }
  if (!tokens.some((token) => token.includes("/comments"))) {
    return false;
  }
  const flag = tokens.findIndex(
    (token) => token === "-X" || token === "--method",
  );
  if (flag !== -1) {
    return (tokens[flag + 1] ?? "GET").toUpperCase() !== "GET";
  }
  return tokens.some((token) => FIELD_FLAGS.has(token));
}

function classify(segment: string): BareSend | undefined {
  const tokens = segment.trim().replace(ASSIGNMENT, "").split(/\s+/);
  const [program, first, second] = tokens;
  if (program === "gh") {
    if ((first === "issue" || first === "pr") && second === "comment") {
      return "gh";
    }
    return first === "api" && apiWrites(segment, tokens) ? "gh" : undefined;
  }
  if (
    program === "herdr" &&
    first === "pane" &&
    (second === "send-text" || second === "send-keys")
  ) {
    return "herdr";
  }
  return undefined;
}

export function bareSends(command: string): BareSend[] {
  return command
    .split(SEPARATOR)
    .map(classify)
    .filter((send): send is BareSend => send !== undefined);
}

export const UNKNOWN_ROLE = "unknown";

export interface SessionSends {
  readonly sessionName: string | undefined;
  readonly bare: Readonly<Record<BareSend, number>>;
}

export interface BareCount {
  role: string;
  gh: number;
  herdr: number;
}

export class BareTally {
  private readonly sessions = new Map<string, BareCount>();

  constructor(private readonly roles: Readonly<Record<string, string>>) {}

  add(id: string, { sessionName, bare }: SessionSends): void {
    if (sessionName === undefined || bare.gh + bare.herdr === 0) {
      return;
    }
    this.sessions.set(id, {
      role: this.roles[sessionName] ?? UNKNOWN_ROLE,
      gh: bare.gh,
      herdr: bare.herdr,
    });
  }

  report(): {
    perSession: Record<string, BareCount>;
    perRole: Record<string, { sessions: number; gh: number; herdr: number }>;
  } {
    const perSession: Record<string, BareCount> = {};
    const perRole: Record<
      string,
      { sessions: number; gh: number; herdr: number }
    > = {};
    for (const [id, count] of this.sessions) {
      perSession[id] = count;
      const total = (perRole[count.role] ??= { sessions: 0, gh: 0, herdr: 0 });
      total.sessions++;
      total.gh += count.gh;
      total.herdr += count.herdr;
    }
    return { perSession: sorted(perSession), perRole: sorted(perRole) };
  }
}

const sorted = <T>(map: Record<string, T>): Record<string, T> =>
  Object.fromEntries(
    Object.entries(map).sort(([a], [b]) => a.localeCompare(b)),
  );
