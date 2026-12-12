# Work graph

The [context map](context-map.md) links to this file.

**Shape**:
The one kind of step a ticket is in a capability's chain: decision, contract,
implementation, live proof or activation, or developer tooling outside any
chain.
_Avoid_: Ticket type, category

**Needed-to-build edge**:
A blocked-by link without which the blocked ticket cannot be written. Any edge
into a ticket that is not a live proof or an activation.
_Avoid_: Hard dependency

**Needed-to-prove edge**:
A blocked-by link that only a proof needs: an edge into a live-proof or
activation ticket. The build it belongs to proceeds against a stub.
_Avoid_: Soft dependency

**Hot-file edge**:
A blocked-by link that exists only because two tickets change the same file,
so they never run at once.
_Avoid_: Merge conflict, lock

**Contract test**:
A test of the boundary between two products, written and owned by the
product that asks for a capability and passed by the product that provides
it before the request closes.
_Avoid_: Integration test, acceptance test

**Merge queue**:
The single ordered line in which approved pull requests land, one at a time,
each brought up to date with main and re-proven before it merges.
_Avoid_: Auto-merge, merge train
