package dev.kore.lanes.spend

import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class SpendOfTest {
    private val early: Instant = Instant.parse("2026-01-01T00:00:00Z")
    private val late: Instant = Instant.parse("2026-06-01T00:00:00Z")

    private val alpha = RequestSummary(key = "lanes-requests-1", title = "First request")
    private val beta = RequestSummary(key = "lanes-requests-2", title = "Second request")

    private fun entry(
        request: String,
        cents: Long,
        currency: String = "USD",
        at: Instant = early,
    ) = SpendEntry(request = request, amountCents = cents, currency = currency, at = at)

    @Test
    fun `adds the entries of one request into its spend`() {
        val result = spendOf(listOf(alpha), listOf(entry(alpha.key, 100), entry(alpha.key, 250)))

        assertThat(result.spendCents).isEqualTo(350L)
        assertThat(result.byRequest).containsExactly(RequestSpend(alpha.key, alpha.title, 350L))
    }

    @Test
    fun `sums the spend of two requests into the spend of the product`() {
        val result =
            spendOf(
                listOf(alpha, beta),
                listOf(entry(alpha.key, 100), entry(beta.key, 250)),
            )

        assertThat(result.spendCents).isEqualTo(350L)
        assertThat(result.byRequest).containsExactly(
            RequestSpend(alpha.key, alpha.title, 100L),
            RequestSpend(beta.key, beta.title, 250L),
        )
    }

    @Test
    fun `gives a product with no requests a spend of zero and no request lines`() {
        val result = spendOf(emptyList(), emptyList())

        assertThat(result.spendCents).isEqualTo(0L)
        assertThat(result.byRequest).isEmpty()
    }

    @Test
    fun `gives a request with no entry a spend of zero`() {
        val result = spendOf(listOf(alpha, beta), listOf(entry(alpha.key, 100)))

        assertThat(result.byRequest).containsExactly(
            RequestSpend(alpha.key, alpha.title, 100L),
            RequestSpend(beta.key, beta.title, 0L),
        )
    }

    @Test
    fun `takes the currency of the earliest entry as the currency of the product`() {
        val result =
            spendOf(
                listOf(alpha),
                listOf(
                    entry(alpha.key, 100, currency = "CAD", at = late),
                    entry(alpha.key, 50, currency = "USD", at = early),
                ),
            )

        assertThat(result.currency).isEqualTo("USD")
    }

    @Test
    fun `takes the first listed entry when two entries share the earliest time`() {
        val result =
            spendOf(
                listOf(alpha),
                listOf(
                    entry(alpha.key, 100, currency = "CAD", at = early),
                    entry(alpha.key, 50, currency = "USD", at = early),
                ),
            )

        assertThat(result.currency).isEqualTo("CAD")
    }

    @Test
    fun `gives a null spend and the sum of each currency when the entries mix currencies`() {
        val result =
            spendOf(
                listOf(alpha, beta),
                listOf(entry(alpha.key, 100, currency = "USD"), entry(beta.key, 40, currency = "CAD")),
            )

        assertThat(result.spendCents).isNull()
        assertThat(result.currencies).isEqualTo(mapOf("USD" to 100L, "CAD" to 40L))
    }

    @Test
    fun `gives a request a null spend when its own entries mix currencies`() {
        val result =
            spendOf(
                listOf(alpha, beta),
                listOf(entry(alpha.key, 100, currency = "USD"), entry(alpha.key, 40, currency = "CAD")),
            )

        assertThat(result.byRequest).containsExactly(
            RequestSpend(alpha.key, alpha.title, null),
            RequestSpend(beta.key, beta.title, 0L),
        )
    }

    @Test
    fun `ignores an entry whose request is not among the requests`() {
        val result = spendOf(listOf(alpha), listOf(entry(alpha.key, 100), entry(beta.key, 900)))

        assertThat(result.spendCents).isEqualTo(100L)
        assertThat(result.currencies).isEqualTo(mapOf("USD" to 100L))
    }
}
