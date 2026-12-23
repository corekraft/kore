package dev.kore.lanes.claims

import dev.kore.lanes.api.ErrorBody

fun leafClaimedError(leaf: Int): ErrorBody =
    ErrorBody(
        code = ClaimRefusal.LEAF_ALREADY_CLAIMED.code,
        message = "Leaf $leaf is already claimed by another sandbox.",
        next = "Pick another leaf, or wait until the claim ends.",
    )
