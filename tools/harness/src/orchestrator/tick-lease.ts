export const TICK_LEASE_MAX_AGE_MS = 30 * 60 * 1000;

export interface LeaseRecord {
  token: string;
  pid: number;
  host: string;
  acquiredAt: string;
}

export interface LeaseStore {
  read(): Promise<LeaseRecord | undefined>;
  create(record: LeaseRecord): Promise<boolean>;
  overwrite(record: LeaseRecord): Promise<void>;
  remove(): Promise<void>;
}

export type LeaseResult =
  | { status: "acquired" }
  | { status: "recovered"; from: LeaseRecord }
  | { status: "held"; holder?: LeaseRecord };

export class TickLease {
  constructor(
    private readonly store: LeaseStore,
    private readonly now: () => Date,
    private readonly token: string,
    private readonly owner: { pid: number; host: string },
    private readonly maxAgeMs: number = TICK_LEASE_MAX_AGE_MS,
  ) {}

  async acquire(): Promise<LeaseResult> {
    const mine = this.record();
    if (await this.store.create(mine)) {
      return { status: "acquired" };
    }
    const holder = await this.store.read();
    if (holder === undefined) {
      return { status: "held" };
    }
    const age = this.now().getTime() - Date.parse(holder.acquiredAt);
    if (age < this.maxAgeMs) {
      return { status: "held", holder };
    }
    await this.store.overwrite(mine);
    const winner = await this.store.read();
    return winner?.token === this.token
      ? { status: "recovered", from: holder }
      : { status: "held", ...(winner === undefined ? {} : { holder: winner }) };
  }

  async release(): Promise<void> {
    if ((await this.store.read())?.token === this.token) {
      await this.store.remove();
    }
  }

  private record(): LeaseRecord {
    return {
      token: this.token,
      pid: this.owner.pid,
      host: this.owner.host,
      acquiredAt: this.now().toISOString(),
    };
  }
}
