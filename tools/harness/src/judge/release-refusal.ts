export class ReleaseRefusal extends Error {
  constructor(
    readonly rule: number,
    reason: string,
  ) {
    super(reason);
  }

  static unless(held: boolean, rule: number, reason: string): asserts held {
    if (!held) {
      throw new ReleaseRefusal(rule, reason);
    }
  }
}
