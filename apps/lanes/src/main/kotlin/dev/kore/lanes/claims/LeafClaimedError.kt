package dev.kore.lanes.claims

import dev.kore.lanes.api.ErrorBody

fun leafClaimedError(leaf: Int): ErrorBody =
    ErrorBody(
        code = ClaimRefusal.LEAF_ALREADY_CLAIMED.code,
        message = "Leaf $leaf already has an open claim, held by another sandbox or by another role.",
        next = "Pick another leaf, or wait until the claim ends.",
    )
