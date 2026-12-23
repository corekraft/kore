package dev.kore.lanes.line

import java.time.Duration
import java.time.Instant

data class LineStation(
    val station: Station,
    val requests: List<LineRequest>,
)

data class LineRequest(
    val request: SourceRequest,
    val spendCents: Long?,
    val currency: String?,
    val ageMinutes: Long?,
    val normalAgeMinutes: Long?,
)

fun lineOf(product: String, requests: List<SourceRequest>, now: Instant): List<LineStation> {
    val own = requests.filter { it.product == product }
    return Station.entries.map { station ->
        LineStation(
            station = station,
            requests = own.filter { it.station == station }.map { lineRequest(it, now) },
        )
    }
}

private fun lineRequest(request: SourceRequest, now: Instant): LineRequest =
    LineRequest(
        request = request,
        spendCents = null,
        currency = null,
        ageMinutes = request.enteredAt?.let { Duration.between(it, now).toMinutes() },
        normalAgeMinutes = null,
    )
