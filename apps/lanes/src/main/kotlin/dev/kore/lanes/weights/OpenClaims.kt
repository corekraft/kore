package dev.kore.lanes.weights

interface OpenClaimCounter {
    fun openClaimsByProduct(): Map<String, Int>
}

class ZeroOpenClaimCounter : OpenClaimCounter {
    override fun openClaimsByProduct(): Map<String, Int> = emptyMap()
}
