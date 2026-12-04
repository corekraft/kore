export interface HardLimit {
  readonly limit: string;
  readonly patterns: readonly RegExp[];
}

export const HARD_LIMITS: readonly HardLimit[] = [
  {
    limit: "destruction",
    patterns: [
      /\b(delet(e|es|ed|ing|ion)|destroy(s|ed|ing)?|destruct\w*|purg\w*|wip(e|es|ed|ing)|(?<![-/])prun\w*|eras\w*|truncat\w*|tear(ing)? down)\b/i,
      /\bdrop (the )?(table|database|cluster|volume)|force[- ]push|reset --hard|rm -rf/i,
      /\bretention (gate|guard|lock)s?\b/i,
      /\bretain(ed)? (data|claims?|volumes?)\b|\bdata retention\b/i,
      /\b(remov\w*|drop\w*|discard\w*|overwrit\w*|reset\w*)\b[^.?!\n]*\b(data|backups?|volumes?|databases?|snapshots?)\b/i,
      /\b(remov\w*|disabl\w*|loosen\w*|weaken\w*|bypass\w*|skip\w*|narrow\w*|drop(s|ping)?)\b[^.?!\n]*\bconsent\b/i,
    ],
  },
  {
    limit: "credentials",
    patterns: [
      /\bwhich (credential|secret|token|password|api key|identity)\b/i,
      /\b(creat(e|es|ing)|grant(s|ing)?|rotat(e|es|ing)|revok(e|es|ing)|mint(s|ing)?|regenerat\w*|reissu\w*|provision(s|ing)?|shar(e|es|ing)|us(e|es|ing)|giv(e|es|ing))\b[^.?!\n]*(?<![-\w])(credentials?|secrets?|tokens?|passwords?|api keys?|private keys?|age keys?|seal keys?|ssh keys?|identit(y|ies)|service accounts?|certificates?)\b/i,
      /(?<![-\w])(credentials?|secrets?|tokens?|passwords?|api keys?|private keys?|age keys?|seal keys?|ssh keys?|identit(y|ies)|service accounts?|certificates?)\b[^.?!\n]*\b(rotat\w*|revok\w*|leak\w*)\b/i,
    ],
  },
  {
    limit: "external-and-spend",
    patterns: [
      /\b(spend(s|ing)?|billing|paid|subscriptions?|sign[- ]?ups?|sign(ing)? up)\b/i,
      /\b(buy(s|ing)?|purchasing|pay(s|ing)? for)\b|\bpurchase (a|an|the|more)\b/i,
      /\b(external|third[- ]party) (services?|providers?|apis?|vendors?)\b/i,
      /\b(open|creat\w*|register\w*|close)\b[^.?!\n]*(?<!service )\baccounts?\b/i,
    ],
  },
  {
    limit: "irreversible-external",
    patterns: [
      /\bpublish(es|ing)?\b[^.?!\n]*\b(packages?|releases?|images?|charts?|artifacts?)\b/i,
      /\b(dispatch\w*|cut(s|ting)?)\b[^.?!\n]*\brelease\b|\brelease workflow\b/i,
      /\bsend\w*\b[^.?!\n]*\be-?mails?\b|\be-?mail (the|a|an)\b/i,
      /\bpublish(es|ing)? v?\d|\bmak(e|es|ing)\b[^.?!\n]*\bpublic\b/i,
      /\btransparency log\b|\brekor\b|\boutside the repository\b|\birreversibl\w*\b/i,
    ],
  },
  {
    limit: "production-activation",
    patterns: [
      /\b(flag activate|activat(e|es|ing)|enabl(e|es|ing)|turn(s|ing)?\b[^.?!\n]*\bon|switch(es|ing)?\b[^.?!\n]*\bon|set(s|ting)?\b[^.?!\n]*\bto true|go(es|ing)? live)\b[^.?!\n]*\b(vps|production|prod)\b/i,
      /\b(vps|production|prod)\b[^.?!\n]*\b(flag activate|activat(e|es|ing)|enabl(e|es|ing)|turn(s|ing)?\b[^.?!\n]*\bon|switch(es|ing)?\b[^.?!\n]*\bon|set(s|ting)?\b[^.?!\n]*\bto true|go(es|ing)? live)\b/i,
    ],
  },
  {
    limit: "charter",
    patterns: [
      /\bsafety section\b|\b(owner|loop)('s)?[- ]charter\b|\badr[- ]?0215\b|0215-the-delivery-loop/i,
      /\bhard[- ]limits?\b|decision\/hard-limits/i,
      /\bmeasur\w* the goal\b|\bgoal[- ](metric|measur\w*)\b|\bscorecard\b|\bgoal[- ]check\b/i,
      /\bowner[- ]interrupts?\b|\bfactory share\b|\bproduct outcomes closed\b/i,
    ],
  },
  {
    limit: "guardrail-loosening",
    patterns: [
      /\benforce(d)? (back )?to audit\b/i,
      /\bguardrails?\b[^.?!\n]*\bto audit\b/i,
      /\b(remov\w*|disabl\w*|loosen\w*|weaken\w*|bypass\w*|skip\w*|narrow\w*|drop(s|ping)?)\b[^.?!\n]*\bguardrails?\b/i,
    ],
  },
];

export function hardLimit(text: string): string | undefined {
  return HARD_LIMITS.find((entry) =>
    entry.patterns.some((pattern) => pattern.test(text)),
  )?.limit;
}

export function namesHardLimit(category: string): boolean {
  return (
    HARD_LIMITS.some((entry) => entry.limit === category) ||
    hardLimit(category) !== undefined
  );
}
