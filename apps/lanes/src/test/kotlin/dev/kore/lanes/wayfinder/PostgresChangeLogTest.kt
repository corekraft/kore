package dev.kore.lanes.wayfinder

import dev.kore.lanes.lane_records.LaneRecordsDatabase
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.Collections
import java.util.concurrent.CountDownLatch
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class PostgresChangeLogTest {
    private val clock = Clock.fixed(Instant.parse("2027-01-02T10:00:00Z"), ZoneOffset.UTC)

    @Test
    fun `gives versions 1 and 2 to two writers that append at the same time on Postgres`() {
        val log = PostgresChangeLog(LaneRecordsDatabase.migratedJdbc(), clock)
        val start = CountDownLatch(1)
        val versions = Collections.synchronizedList(mutableListOf<Long>())
        val writers =
            (1..2).map {
                Thread {
                    start.await()
                    versions.add(log.append("goal", emptyMap(), "caller").version)
                }
            }
        writers.forEach { it.start() }
        start.countDown()
        writers.forEach { it.join() }

        assertThat(versions.sorted()).containsExactly(1L, 2L)
    }

    @Test
    fun `names the same last version when the log is opened again on the same database`() {
        val jdbc = LaneRecordsDatabase.migratedJdbc()
        PostgresChangeLog(jdbc, clock).apply {
            append("goal", mapOf("title" to "first"), "owner")
            append("goal", mapOf("title" to "second"), "owner")
        }

        val reopened = PostgresChangeLog(jdbc, clock)

        assertThat(reopened.lastVersion()).isEqualTo(2L)
        assertThat(reopened.read(upToVersion = 2).map { it.body }).containsExactly(
            mapOf("title" to "first"),
            mapOf("title" to "second"),
        )
    }
}
