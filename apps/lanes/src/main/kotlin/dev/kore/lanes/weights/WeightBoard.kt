package dev.kore.lanes.weights

data class ProductWeight(val product: String, val weight: Long, val share: Double, val realShare: Double)

sealed class SetWeightOutcome {
    object Written : SetWeightOutcome()

    object Unchanged : SetWeightOutcome()

    object Repeated : SetWeightOutcome()

    object KeyReused : SetWeightOutcome()

    data class StaleVersion(val current: Long) : SetWeightOutcome()
}

class WeightBoard(
    private val store: WeightStore,
    private val claims: OpenClaimCounter,
    private val keys: CompletedKeyStore,
) {
    fun setWeight(product: String, weight: Long, reason: String) {
        store.append(WeightEntry(product, weight, reason))
    }

    @Synchronized
    fun setWeight(key: String, product: String, weight: Long, reason: String, version: Long): SetWeightOutcome {
        val call = CompletedSetWeight(product, weight, reason, version)
        val completed = keys.find(key)
        if (completed != null) return if (completed == call) SetWeightOutcome.Repeated else SetWeightOutcome.KeyReused
        val entries = store.entries()
        val current = entries.count { it.product == product }.toLong()
        if (version != current) return SetWeightOutcome.StaleVersion(current)
        val last = entries.lastOrNull { it.product == product }
        val unchanged = last != null && last.weight == weight && last.reason == reason
        if (!unchanged) store.append(WeightEntry(product, weight, reason))
        keys.record(key, call)
        return if (unchanged) SetWeightOutcome.Unchanged else SetWeightOutcome.Written
    }

    fun listWeights(): List<ProductWeight> {
        val weights = store.currentWeights()
        val openClaims = claims.openClaimsByProduct()
        val products = (weights.keys + openClaims.keys).sorted()
        val weightTotal = products.sumOf { weights[it] ?: 0L }
        val claimTotal = products.sumOf { (openClaims[it] ?: 0).toLong() }
        return products.map { product ->
            val weight = weights[product] ?: 0L
            val claimCount = (openClaims[product] ?: 0).toLong()
            ProductWeight(
                product = product,
                weight = weight,
                share = ratio(weight, weightTotal),
                realShare = ratio(claimCount, claimTotal),
            )
        }
    }

    private fun ratio(part: Long, total: Long): Double = if (total == 0L) 0.0 else part.toDouble() / total
}
