package dev.kore.bff.cockpit

import java.time.Duration
import java.time.Instant
import tools.jackson.databind.json.JsonMapper
import tools.jackson.databind.node.ObjectNode

internal const val SANDBOX_KIND = "sandbox"
internal const val SANDBOX_KEY_PREFIX = "registration/sandbox/"

private const val SANDBOX_SHOWN_MAX = 20
private const val ENDED_STATE = "ended"
private val SANDBOX_STALE_AFTER: Duration = Duration.ofMinutes(90)
private val SANDBOX_LEFT_OUT_AFTER: Duration = Duration.ofHours(24)
private val MAPPER = JsonMapper.builder().build()

data class SandboxList(
    val total: Int,
    val items: List<ObjectNode>,
)

object SandboxRows {
    fun of(
        records: List<LatestRecord>,
        now: Instant,
    ): SandboxList {
        val listed =
            records
                .filter { it.kind == SANDBOX_KIND && isListed(it, now) }
                .sortedWith(
                    compareByDescending<LatestRecord> { it.observedAt }.thenBy { it.subjectKey }
                )
        val fitting = listed.filter { fitsLayout(it) }
        return SandboxList(listed.size, fitting.take(SANDBOX_SHOWN_MAX).map { rowOf(it, now) })
    }

    private fun fitsLayout(record: LatestRecord): Boolean =
        SandboxReportCheck.check(record.body).isEmpty()

    private fun isListed(
        record: LatestRecord,
        now: Instant,
    ): Boolean =
        record.body.path("state").asString() != ENDED_STATE &&
            Duration.between(record.observedAt, now) < SANDBOX_LEFT_OUT_AFTER

    private fun rowOf(
        record: LatestRecord,
        now: Instant,
    ): ObjectNode =
        MAPPER.createObjectNode().apply {
            put("product", record.body.path("product").asString())
            put("lane", record.body.path("lane").asString())
            put("sandbox", record.body.path("sandbox").asString())
            put("state", record.body.path("state").asString())
            put(
                "link",
                record.body.path("workItem").path("link").asString(),
            )
            put("observedAt", record.observedAt.toString())
            put("stale", Duration.between(record.observedAt, now) >= SANDBOX_STALE_AFTER)
        }
}
