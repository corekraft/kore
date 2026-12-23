package dev.kore.lanes.view

import dev.kore.lanes.weights.WeightStore

class WeightStoreProductCatalog(private val store: WeightStore) : ProductCatalog {
    override fun products(): List<String> = store.currentWeights().keys.sorted()
}
