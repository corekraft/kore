# From Name serving

The [context map](context-map.md) links to this file.

**Internal zone**:
`<organizationId>.<internal domain>`: the name an organization owns under the
internal domain, beside its public zone, so suborg `api` owns
`api.internal.example.com` on a platform with an external Gateway. On a
one-domain platform the internal zone is the public zone. A suborg states its
internal zone in its record, as it states its zone; the two never coincide
where the domains differ.
_Avoid_: Private zone, tailnet zone
