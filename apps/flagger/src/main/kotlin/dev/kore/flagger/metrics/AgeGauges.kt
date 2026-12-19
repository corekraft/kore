package dev.kore.flagger.metrics

import dev.kore.flagger.holds.HoldAllRow
import dev.kore.flagger.rollout.ReturnNotice
import dev.kore.flagger.rollout.StageRecordStore
import io.micrometer.core.instrument.Gauge
import io.micrometer.core.instrument.MeterRegistry
import io.micrometer.core.instrument.binder.MeterBinder
import org.jdbi.v3.core.Jdbi
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.concurrent.atomic.AtomicLong

interface AgeSource {
    fun openNotices(): List<ReturnNotice>

    fun standingHolds(): List<HoldAllRow>
}

@Component
class FlaggerAgeSource(private val jdbi: Jdbi, private val stageRecords: StageRecordStore) : AgeSource {
    override fun openNotices(): List<ReturnNotice> = appsOfFlags().flatMap { stageRecords.openNotices(it) }

    override fun standingHolds(): List<HoldAllRow> =
        jdbi.withHandle<List<HoldAllRow>, Exception> { handle ->
            handle.createQuery("SELECT standing, since, source_url, checked_at FROM holds WHERE scope = 'all'")
                .map { rs, _ ->
                    HoldAllRow(
                        rs.getBoolean("standing"),
                        rs.getObject("since", OffsetDateTime::class.java),
                        rs.getString("source_url"),
                        rs.getObject("checked_at", OffsetDateTime::class.java),
                    )
                }
                .list()
        }

    private fun appsOfFlags(): List<String> =
        jdbi.withHandle<List<String>, Exception> { handle ->
            handle.createQuery("SELECT DISTINCT app FROM flags ORDER BY app")
                .mapTo(String::class.java)
                .list()
        }
}

@Component
class AgeGauges(private val source: AgeSource, private val clock: Clock) : MeterBinder {
    private val lastNoticeAge = AtomicLong(0L)
    private val lastHoldAge = AtomicLong(0L)

    override fun bindTo(registry: MeterRegistry) {
        Gauge.builder(RETURN_NOTICE_AGE_METRIC, this) { it.noticeAgeSeconds() }.register(registry)
        Gauge.builder(HOLD_AGE_METRIC, this) { it.holdAgeSeconds() }.register(registry)
    }

    private fun noticeAgeSeconds(): Double =
        keepLastValueOnFailure(RETURN_NOTICE_AGE_METRIC, lastNoticeAge) {
            oldestReturnNoticeAgeSeconds(source.openNotices(), now())
        }

    private fun holdAgeSeconds(): Double =
        keepLastValueOnFailure(HOLD_AGE_METRIC, lastHoldAge) {
            oldestHoldAgeSeconds(source.standingHolds(), now())
        }

    private fun now(): OffsetDateTime = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)

    private fun keepLastValueOnFailure(name: String, last: AtomicLong, read: () -> Long): Double {
        try {
            last.set(read())
        } catch (error: Exception) {
            log.error("The gauge {} keeps its last value, because its read failed. Check that the flag service can reach its database.", name, error)
        }
        return last.get().toDouble()
    }

    private companion object {
        private val log = LoggerFactory.getLogger(AgeGauges::class.java)
    }
}
