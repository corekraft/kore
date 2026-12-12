---
status: active
summary: What a dormant domain is, how the eight dormant domains were found, and how a dormant domain gets a lane.
last-verified: 2026-12-12
owner: platform
---

# Dormant domains

Part of the [Context map](context-map.md).

A dormant domain has accepted ADRs but no item in the owner's map, so it has no
lane. It still gets a charter with `owns:`, a capability list and a glossary,
so that every ADR and every file has a home.

Its row in the products table lists the open issues outside the map that are
plainly its own, so the labelling script gives them its label. A label starts
nothing: the domain stays dormant, with no lane, until the owner ranks it or
one of its items (the product ranking, #2223 to #2226). Its first ranked item
gives it a lane. Until then its items wait, like any unranked item. A
capability request filed against a dormant domain waits the same way, unranked
like #2037, and its requester stays blocked on it until the owner ranks the
domain or the request. Specs get no label and are not listed.

These eight were found by grouping the capabilities that the ADRs decide and
the code implements, never by folder. An ADR named below is evidence for the
grouping, not its classification: the
[classification list](../decisions/classification.yaml) (#2314) places
every ADR, and an ADR named in two places is split there. None of the eight
claims code or a capability one of the 16 owns. Where a dormant domain meets
one of the 16, the line below says which side owns what.

The code lines name the main paths each charter starts its `owns:` from, so
that an overlap with the 16 can be read off the paths. They are a starting
point, not the claim: the charter's `owns:` globs are the claim, and the
ownership check (#2279) tests them mechanically, failing on two charters
owning one file. `tools/kore/src/platform/` and `tools/kore/src/config/` are
code domains that serve many domains, so their files are named one module
family at a time, and #2279 reports each code domain that straddles domains
as an audit finding for the charters to settle.
