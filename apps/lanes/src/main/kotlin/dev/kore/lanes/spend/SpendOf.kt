package dev.kore.lanes.spend

import java.time.Instant

data class SpendEntry(
    val request: String,
    val amountCents: Long,
    val currency: String,
    val at: Instant,
)

data class RequestSummary(
    val key: String,
    val title: String,
)

data class RequestSpend(
    val key: String,
    val title: String,
    val spendCents: Long?,
)

data class ProductSpend(
    val spendCents: Long?,
    val currency: String?,
    val byRequest: List<RequestSpend>,
    val currencies: Map<String, Long>,
)

fun spendOf(requests: List<RequestSummary>, entries: List<SpendEntry>): ProductSpend {
    val keys = requests.mapTo(mutableSetOf()) { it.key }
    val own = entries.filter { it.request in keys }
    val byRequest =
        requests.map { request ->
            RequestSpend(request.key, request.title, spendOfEntries(own.filter { it.request == request.key }))
        }

    return ProductSpend(
        spendCents = spendOfEntries(own),
        currency = own.minByOrNull { it.at }?.currency,
        byRequest = byRequest,
        currencies = own.groupBy { it.currency }.mapValues { (_, same) -> same.sumOf { it.amountCents } },
    )
}

private fun spendOfEntries(entries: List<SpendEntry>): Long? {
    if (entries.isEmpty()) {
        return 0L
    }
    val first = entries.minBy { it.at }.currency
    return if (entries.all { it.currency == first }) entries.sumOf { it.amountCents } else null
}
