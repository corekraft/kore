package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditLog

data class ProductWeight(val product: String, val weight: Long, val share: Double, val realShare: Double)

class WeightBoard(
    private val store: WeightStore,
    private val claims: OpenClaimCounter,
    private val audit: AuditLog,
) {
    @Synchronized
    fun setWeight(product: String, weight: Long, reason: String) {
        val last = store.entries().lastOrNull { it.product == product }
        if (last != null && last.weight == weight && last.reason == reason) return
        val before = store.currentWeights()[product] ?: 0L
        audit.audit(
            caller = CALLER,
            subject = "weight/$product",
            before = before.toString(),
            after = weight.toString(),
            reason = reason,
        )
        store.append(WeightEntry(product, weight, reason))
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

    companion object {
        const val CALLER = "set-weight"
    }
}
