package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditLog
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.productSlugOf
import dev.kore.lanes.wayfinder.eligibility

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

sealed interface ListWeightsOutcome {
    data class Done(val weights: List<ProductWeight>) : ListWeightsOutcome

    data class Refused(val result: GitHubResult.Refused) : ListWeightsOutcome
}

class WeightBoard(
    private val store: WeightStore,
    private val claims: OpenClaimCounter,
    private val audit: AuditLog,
    private val port: GitHubPort,
) {
    @Synchronized
    fun setWeight(key: String, product: String, weight: Long, reason: String, version: Long, caller: String): SetWeightOutcome {
        val entries = store.entries()
        val stored = entries.firstOrNull { it.key == key && it.caller == caller }
        if (stored != null) {
            val sameCall = stored.product == product && stored.weight == weight && stored.reason == reason &&
                stored.version == version
            return if (sameCall) SetWeightOutcome.Repeated else SetWeightOutcome.KeyReused
        }
        val current = entries.count { it.product == product && it.changed }.toLong()
        if (version != current) return SetWeightOutcome.StaleVersion(current)
        val last = entries.lastOrNull { it.product == product && it.changed }
        if (last != null && last.weight == weight && last.reason == reason) {
            store.append(WeightEntry(product, weight, reason, key, version, changed = false, caller = caller))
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
        store.append(WeightEntry(product, weight, reason, key, version, caller = caller))
        return SetWeightOutcome.Written
    }

    @Synchronized
    fun listWeights(): ListWeightsOutcome {
        val weights = store.currentWeights()
        val versions = store.entries().filter { it.changed }.groupingBy { it.product }.eachCount()
        val openClaims =
            when (val counted = claims.openClaimsByProduct()) {
                is GitHubResult.Done -> counted.value
                is GitHubResult.Refused -> return ListWeightsOutcome.Refused(counted)
            }
        val products = (weights.keys + openClaims.keys).sorted()
        val eligibleProducts = mutableSetOf<String>()
        for (product in products) {
            val leaves =
                when (val open = port.openLeaves(product)) {
                    is GitHubResult.Done -> open.value
                    is GitHubResult.Refused -> return ListWeightsOutcome.Refused(open)
                }
            for (leaf in leaves) {
                val leafProduct = productSlugOf(leaf.labels) ?: continue
                if (leafProduct !in products) continue
                when (val result = eligibility(leaf.number, port)) {
                    is GitHubResult.Done -> if (result.value == "eligible") eligibleProducts += leafProduct
                    is GitHubResult.Refused -> return ListWeightsOutcome.Refused(result)
                }
            }
        }
        val weightTotal = products.filter { it in eligibleProducts }.sumOf { weights[it] ?: 0L }
        val claimTotal = products.sumOf { (openClaims[it] ?: 0).toLong() }
        val listed =
            products.map { product ->
                val weight = weights[product] ?: 0L
                val claimCount = (openClaims[product] ?: 0).toLong()
                ProductWeight(
                    product = product,
                    weight = weight,
                    share = if (product in eligibleProducts) ratio(weight, weightTotal) else 0.0,
                    realShare = ratio(claimCount, claimTotal),
                    version = (versions[product] ?: 0).toLong(),
                )
            }
        return ListWeightsOutcome.Done(listed)
    }

    private fun ratio(part: Long, total: Long): Double = if (total == 0L) 0.0 else part.toDouble() / total
}
