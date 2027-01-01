package dev.kore.lanes.view

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.weights.WeightStore

class WeightStoreProductCatalog(
    private val store: WeightStore,
    private val flags: FlagSource,
) : ProductCatalog {
    override fun products(): List<String> =
        if (isOn(FLAG, flags)) store.currentWeights().keys.sorted() else emptyList()

    companion object {
        const val FLAG = "lanes-weights"
    }
}
