package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditLog

data class ProductWeight(
    val product: String,
    val weight: Long,
    val share: Double,
    val realShare: Double,
    val version: Long,
)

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
    private val audit: AuditLog,
) {
    @Synchronized
    fun setWeight(key: String, product: String, weight: Long, reason: String, version: Long, caller: String = CALLER): SetWeightOutcome {
        val entries = store.entries()
        val stored = entries.firstOrNull { it.key == key }
        if (stored != null) {
            val sameCall = stored.product == product && stored.weight == weight && stored.reason == reason &&
                stored.version == version
            return if (sameCall) SetWeightOutcome.Repeated else SetWeightOutcome.KeyReused
        }
        val current = entries.count { it.product == product && it.changed }.toLong()
        if (version != current) return SetWeightOutcome.StaleVersion(current)
        val last = entries.lastOrNull { it.product == product && it.changed }
        if (last != null && last.weight == weight && last.reason == reason) {
            store.append(WeightEntry(product, weight, reason, key, version, changed = false))
            return SetWeightOutcome.Unchanged
        }
        audit.audit(
            caller = caller,
            subject = "weight/$product",
            before = (last?.weight ?: 0L).toString(),
            after = weight.toString(),
            reason = reason,
            key = key,
        )
        store.append(WeightEntry(product, weight, reason, key, version))
        return SetWeightOutcome.Written
    }

    @Synchronized
    fun listWeights(): List<ProductWeight> {
        val weights = store.currentWeights()
        val versions = store.entries().filter { it.changed }.groupingBy { it.product }.eachCount()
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
                version = (versions[product] ?: 0).toLong(),
            )
        }
    }

    private fun ratio(part: Long, total: Long): Double = if (total == 0L) 0.0 else part.toDouble() / total

    companion object {
        const val CALLER = "set-weight"
    }
}
