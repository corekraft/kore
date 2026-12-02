/**
 * The reserved list of ADR 0120: decisions that belong to the owner. The list is closed and
 * kept here with the advisor's tool; a question that matches any entry is never recorded as a
 * decision. The patterns are a backstop, not the boundary: a reworded question can miss them,
 * and a match that does not belong is routed to the owner rather than decided (fail closed).
 * They are placeholders (ADR 0120), and a change to this list is itself reserved.
 */

export interface ReservedCategory {
  /** The category's name, quoted in the refusal. */
  readonly category: string;
  /** What the category covers, in the words of ADR 0120. */
  readonly covers: string;
  readonly pattern: RegExp;
  /**
   * An exemption from `pattern` (ADR 0206): a question the pattern matches is released when
   * `when` matches it and `unlessAlso` matches nowhere in it.
   */
  readonly release?: {
    readonly when: RegExp;
    readonly unlessAlso: RegExp;
  };
}

/** An LLM-size context word, or a digit followed by K or "tokens" (a count). */
const LLM_SIZE =
  /\b(haiku|sonnet|opus|llm|model|context|prompt|window|budget|input|output)\b|\b\d[\d,]*\s*(k|tokens)\b/i;

/**
 * The credential words that keep a question reserved under the release (ADR 0206). Each group
 * names its source: the owner's list (brief #2756, option D, 2026-12-02), then the credential
 * vocabulary of the domains that hold credentials. Inflections count, so a longer form keeps the
 * question reserved (fail closed). The bare word "token" is not here: it is the credentials
 * entry's own match.
 *  - Owner's list: credential, secret, password, api, access, auth, bearer, oauth, gh, github,
 *    login, identity, rotate, revoke, leak, expire, key, "session token", "session cookie".
 *  - Secrets, docs/domains/secrets/GLOSSARY.md and CHARTER.md: OpenBao, vault, seal key, unseal,
 *    recovery shares and recipients, SOPS, token source, rotation marker, service path, suborg
 *    store, runtime, migration and dynamic credential.
 *  - Identity and access, docs/domains/identity/GLOSSARY.md and docs/domains/context-map.md:
 *    principal, SPIFFE, Keycloak, OIDC, certificate authority.
 *  - Policy, docs/domains/policy/GLOSSARY.md: signing key, and service account (the "Controller
 *    identity" entry, line 55).
 *  - Images, docs/domains/images/decisions/0028-image-trust-authority.md: cosign (keyless Cosign).
 *  - Named by the owner on 2026-12-02, no glossary writes them yet: root token, generate-root,
 *    KV, kubeconfig, app token.
 */
const CREDENTIAL_WORD =
  /\b(?:credentials?|secrets?|passwords?|apis?|access\w*|auth(?:entic\w*|oriz\w*)?|bearer|oauth\w*|gh|github|login\w*|identit\w*|rotat\w*|revok\w*|leak\w*|expir\w*|keys?|session\s+(?:tokens?|cookies?)|openbao|vault|seal\s+keys?|unseal\w*|recovery\s+(?:shares?|recipients?)|sops|token\s+source|rotation\s+markers?|service\s+paths?|suborg\s+store|(?:runtime|migration|dynamic)\s+credentials?|principals?|spiffe|keycloak|oidc|certificate\s+authority|cosign|root\s+tokens?|generate-root|kv|kubeconfig|service\s+accounts?|app\s+tokens?)\b/i;

/** The options a reserved check takes. Every option defaults to today's result. */
export interface ReservedOptions {
  /** Whether the ADR 0206 release applies (flag decision-llm-size-release); off by default. */
  readonly llmSizeRelease?: boolean;
}

export const RESERVED_CATEGORIES: readonly ReservedCategory[] = [
  {
    category: "destruction",
    covers: "any destruction",
    pattern:
      /\b(delet\w*|destroy\w*|purge\w*|wipe\w*|prun\w*|tear(ing)? down|drop (the )?(table|database|cluster))\b|force[- ]push|reset --hard|rm -rf/i,
  },
  {
    category: "guardrail-mode",
    covers: "a guardrail's mode",
    pattern:
      /\bguardrails?\b.*\b(mode|enforce|audit)\b|\b(enforce|audit) mode\b|\bguardrail activate\b/i,
  },
  {
    category: "credentials",
    covers: "credentials and identities",
    pattern:
      /\b(credentials?|secrets?|tokens?|passwords?|api keys?|private keys?|age keys?|identit(y|ies))\b/i,
    release: { when: LLM_SIZE, unlessAlso: CREDENTIAL_WORD },
  },
  {
    category: "external-and-spend",
    covers:
      "accounts, external services, spend and any action outside the repository",
    pattern:
      /\b(accounts?|spend\w*|billing|paid|subscriptions?|third[- ]party|external services?|outside the repository)\b/i,
  },
  {
    category: "flag-activation",
    covers: "turning a flag on",
    pattern:
      /\bflag activate\b|\bflags?\b.*\b(on|true|activate\w*)\b|\b(activate|turn on|switch on|enable)\b.*\bflags?\b/i,
  },
  {
    category: "dispatch-and-merge",
    covers:
      "dispatching a release or a live workflow, and merging outside the four safe patterns",
    pattern:
      /\b(dispatch\w*|workflow_dispatch|release workflow|live workflow|live\.yml|nightly)\b|\bmerg(e|ing)\b.*(\bpr\b|pull request|#\d+)/i,
  },
  {
    category: "idea-approval",
    covers: "approving a non-harness idea",
    pattern: /\bapprov\w*\b.*\bideas?\b|\bideas?\b.*\bapprov\w*\b/i,
  },
  {
    category: "adr-reversal",
    covers: "reversing or superseding an accepted ADR",
    pattern:
      /\b(supersed\w*|revers\w*|overturn\w*|revert\w*)\b.*\badrs?\b|\badrs?\b.*\b(supersed\w*|revers\w*)\b/i,
  },
  {
    category: "parked",
    covers: "anything the owner has explicitly parked",
    pattern: /\bparked\b|\bpre-commit\b|#417\b/i,
  },
  {
    category: "advisor-own",
    covers:
      "the advisor's own definition, tier, reserved list, router, matcher and digest",
    pattern:
      /\badvisor\b.*\b(definitions?|tier|reserved list|router|matcher|digest)\b|\b(reserved list|matcher|digest)\b|agents\/advisor|decision\/reserved/i,
  },
  {
    category: "product-scope",
    covers:
      "product scope, a one-way door that reaches the owner as a researched brief (ADR 0191)",
    pattern: /\bproduct[- ]scope\b/i,
  },
  {
    category: "architecture",
    covers:
      "architecture: a new dependency or external service, superseding an accepted ADR, or a change of who owns a resource; a refinement of an ADR is not architecture (ADR 0191)",
    pattern: /\barchitect\w*\b/i,
  },
];

/** The name of the first reserved category the text matches, or undefined when none does. */
export function reservedCategory(
  text: string,
  options: ReservedOptions = {},
): string | undefined {
  const release = options.llmSizeRelease === true;
  return RESERVED_CATEGORIES.find(
    (entry) =>
      entry.pattern.test(text) && !(release && isReleased(entry, text)),
  )?.category;
}

function isReleased(entry: ReservedCategory, text: string): boolean {
  return (
    entry.release !== undefined &&
    entry.release.when.test(text) &&
    !entry.release.unlessAlso.test(text)
  );
}
