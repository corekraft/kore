package dev.kore.lanes.weights

import java.math.BigDecimal
import java.time.Instant

data class SlotProduct(
    val slug: String,
    val weight: BigDecimal,
    val hasEligibleLeaf: Boolean,
    val openWorkerClaims: Int,
    val lastGrantAt: Instant?,
    val stopTheLine: Boolean,
)

private val oldestGrantThenSlug: Comparator<SlotProduct> =
    compareBy<SlotProduct, Instant?>(nullsFirst()) { it.lastGrantAt }.thenBy { it.slug }

fun choose(products: List<SlotProduct>): String? {
    products.forEach(::requireValid)

    val stopping = products.filter { it.stopTheLine }
    if (stopping.isNotEmpty()) {
        return stopping.minWith(oldestGrantThenSlug).slug
    }

    val taking = products.filter { it.hasEligibleLeaf && it.weight.signum() > 0 }
    if (taking.isEmpty()) {
        return null
    }

    val weightTotal = taking.fold(BigDecimal.ZERO) { sum, product -> sum + product.weight }
    val claimTotal = products.sumOf { it.openWorkerClaims.toLong() }
    val claimDivisor = if (claimTotal == 0L) 1L else claimTotal

    return taking
        .map { product -> product to gapNumerator(product, weightTotal, claimDivisor) }
        .minWith(
            compareByDescending<Pair<SlotProduct, BigDecimal>> { it.second }
                .thenComparator { a, b -> oldestGrantThenSlug.compare(a.first, b.first) },
        )
        .first
        .slug
}

private fun gapNumerator(product: SlotProduct, weightTotal: BigDecimal, claimDivisor: Long): BigDecimal =
    product.weight * BigDecimal.valueOf(claimDivisor) - BigDecimal(product.openWorkerClaims) * weightTotal

private fun requireValid(product: SlotProduct) {
    require(product.weight.signum() >= 0) {
        "Product `${product.slug}` has weight ${product.weight}. Set its weight to zero or more."
    }
    require(product.openWorkerClaims >= 0) {
        "Product `${product.slug}` has ${product.openWorkerClaims} open worker claims. Count its open claims as zero or more."
    }
}
