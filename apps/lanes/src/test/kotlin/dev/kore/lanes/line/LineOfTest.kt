package dev.kore.lanes.line

import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class LineOfTest {
    private val now: Instant = Instant.parse("2026-12-23T12:00:00Z")

    private fun request(
        key: String,
        station: Station,
        product: String = "lanes",
        enteredAt: Instant? = null,
    ) = SourceRequest(
        product = product,
        key = key,
        title = "Request $key",
        link = "https://github.com/corekraft/kore/issues/$key",
        station = station,
        enteredAt = enteredAt,
    )

    @Test
    fun `gives the five stations of a product in the order received, grilling, specced, delivering, live`() {
        val line = lineOf("lanes", emptyList(), now)

        assertThat(line.map { it.station }).containsExactly(
            Station.RECEIVED,
            Station.GRILLING,
            Station.SPECCED,
            Station.DELIVERING,
            Station.LIVE,
        )
    }

    @Test
    fun `counts two requests in grilling and one in live on those stations`() {
        val line =
            lineOf(
                "lanes",
                listOf(
                    request("1", Station.GRILLING),
                    request("2", Station.GRILLING),
                    request("3", Station.LIVE),
                ),
                now,
            )

        assertThat(line.map { it.requests.size }).containsExactly(0, 2, 0, 0, 1)
    }

    @Test
    fun `leaves out a request of another product`() {
        val line =
            lineOf(
                "lanes",
                listOf(
                    request("1", Station.GRILLING, product = "undercurrent"),
                    request("2", Station.GRILLING),
                ),
                now,
            )

        val grilling = line.single { it.station == Station.GRILLING }
        assertThat(grilling.requests.map { it.request.key }).containsExactly("2")
    }

    @Test
    fun `gives a product with no request five empty stations`() {
        val line = lineOf("lanes", emptyList(), now)

        assertThat(line).hasSize(5)
        assertThat(line.all { it.requests.isEmpty() }).isTrue()
    }

    @Test
    fun `gives a request with no entry time the age null`() {
        val line = lineOf("lanes", listOf(request("1", Station.RECEIVED, enteredAt = null)), now)

        val received = line.single { it.station == Station.RECEIVED }
        assertThat(received.requests.single().ageMinutes).isNull()
    }

    @Test
    fun `gives a request the age in minutes from its entry time to now`() {
        val entered = now.minusSeconds(90 * 60)
        val line = lineOf("lanes", listOf(request("1", Station.RECEIVED, enteredAt = entered)), now)

        val received = line.single { it.station == Station.RECEIVED }
        assertThat(received.requests.single().ageMinutes).isEqualTo(90L)
    }

    @Test
    fun `leaves the spend, the currency and the normal age of each request null`() {
        val line = lineOf("lanes", listOf(request("1", Station.SPECCED)), now)

        val specced = line.single { it.station == Station.SPECCED }.requests.single()
        assertThat(specced.spendCents).isNull()
        assertThat(specced.currency).isNull()
        assertThat(specced.normalAgeMinutes).isNull()
    }
}
