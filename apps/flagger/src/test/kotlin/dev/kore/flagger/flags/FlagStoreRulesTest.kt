package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.sql.Types
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.concurrent.Callable
import java.util.concurrent.CyclicBarrier
import java.util.concurrent.Executors

class FlagStoreRulesTest : ApiTest() {
    @Autowired
    private lateinit var store: FlagStore

    private val now: OffsetDateTime = OffsetDateTime.of(2026, 12, 18, 12, 0, 0, 0, ZoneOffset.UTC)
    private val clockStart: OffsetDateTime = now.minusDays(1)
    private val subject = ByteArray(32)

    private fun revisionOf(flag: String): Long =
        jdbc.sql("SELECT revision FROM flags WHERE app = :app AND flag = :flag")
            .param("app", app).param("flag", flag).query(Long::class.java).single()

    private fun insertAudience(kind: String, endsAt: OffsetDateTime, group: String? = null) {
        jdbc.sql(
            "INSERT INTO audiences (app, flag, kind, group_name, subject_ref, ends_at, added_by, added_at) " +
                "VALUES (:app, 'screen', :kind, :group, :ref, :ends, 'rules-test', :at)",
        )
            .param("app", app).param("kind", kind).param("group", group, Types.VARCHAR)
            .param("ref", subject).param("ends", endsAt).param("at", now)
            .update()
    }

    private fun clearHolds() {
        jdbc.sql("DELETE FROM hold_all_periods").update()
    }

    private fun insertHold(since: OffsetDateTime, endedAt: OffsetDateTime?) {
        jdbc.sql("INSERT INTO hold_all_periods (since, ended_at, source_url) VALUES (:since, :ended, :source)")
            .param("since", since).param("ended", endedAt, Types.TIMESTAMP_WITH_TIMEZONE).param("source", HOLD_SOURCE)
            .update()
    }

    @Test
    fun `a user whose end is one millisecond before now does not count as live`() {
        declareFlag("screen")
        insertAudience("user", now.minusNanos(1_000_000))

        assertEquals(0, store.liveAudienceCount(app, "screen", now))
    }

    @Test
    fun `a user whose end is exactly now does not count as live`() {
        declareFlag("screen")
        insertAudience("user", now)

        assertEquals(0, store.liveAudienceCount(app, "screen", now))
    }

    @Test
    fun `a user whose end is one millisecond after now counts as live`() {
        declareFlag("screen")
        insertAudience("user", now.plusNanos(1_000_000))

        assertEquals(1, store.liveAudienceCount(app, "screen", now))
    }

    @Test
    fun `a group member does not count as a live user`() {
        declareFlag("screen")
        insertAudience("group", now.plusHours(1), group = "beta")

        assertEquals(0, store.liveAudienceCount(app, "screen", now))
    }

    @Test
    fun `a group member whose end is one millisecond before now does not count as live`() {
        declareFlag("screen")
        insertAudience("group", now.minusNanos(1_000_000), group = "beta")

        assertEquals(0, store.liveGroupCount(app, "screen", now))
    }

    @Test
    fun `a group member whose end is exactly now does not count as live`() {
        declareFlag("screen")
        insertAudience("group", now, group = "beta")

        assertEquals(0, store.liveGroupCount(app, "screen", now))
    }

    @Test
    fun `a group member whose end is one millisecond after now counts as live`() {
        declareFlag("screen")
        insertAudience("group", now.plusNanos(1_000_000), group = "beta")

        assertEquals(1, store.liveGroupCount(app, "screen", now))
    }

    @Test
    fun `a user does not count as a live group member`() {
        declareFlag("screen")
        insertAudience("user", now.plusHours(1))

        assertEquals(0, store.liveGroupCount(app, "screen", now))
    }

    @Test
    fun `holdPeriods drops a period that starts at now`() {
        clearHolds()
        insertHold(since = now, endedAt = null)

        assertEquals(emptyList<OffsetDateTime>(), store.holdPeriods(clockStart, now).map { it.first })
    }

    @Test
    fun `holdPeriods keeps a period that started before now and ended after the clock start`() {
        clearHolds()
        insertHold(since = now.minusHours(1), endedAt = now.minusMinutes(30))

        assertEquals(listOf(now.minusHours(1).toInstant()), store.holdPeriods(clockStart, now).map { it.first.toInstant() })
    }

    @Test
    fun `holdPeriods keeps an open period that started before now`() {
        clearHolds()
        insertHold(since = now.minusHours(1), endedAt = null)

        assertEquals(listOf(now.minusHours(1).toInstant()), store.holdPeriods(clockStart, now).map { it.first.toInstant() })
    }

    @Test
    fun `holdPeriods drops a period that ended exactly at the clock start`() {
        clearHolds()
        insertHold(since = clockStart.minusHours(2), endedAt = clockStart)

        assertEquals(emptyList<OffsetDateTime>(), store.holdPeriods(clockStart, now).map { it.first })
    }

    @Test
    fun `holdPeriods keeps a period that ends one millisecond after the clock start`() {
        clearHolds()
        insertHold(since = clockStart.minusHours(2), endedAt = clockStart.plusNanos(1_000_000))

        assertEquals(
            listOf(clockStart.minusHours(2).toInstant()),
            store.holdPeriods(clockStart, now).map { it.first.toInstant() },
        )
    }

    @Test
    fun `the revision rises by exactly one for each audience call, each advance and each return`() {
        declareFlag("screen")
        passTheStageMinimum()
        val seen = mutableListOf(revisionOf("screen"))
        check(nameUser("screen", "user-a", seen.last()).status() == 200)
        seen += revisionOf("screen")
        check(nameUser("screen", "user-b", seen.last()).status() == 200)
        seen += revisionOf("screen")
        check(advance("screen", seen.last()).status() == 200)
        seen += revisionOf("screen")
        check(returnFlag("screen", seen.last(), 0).status() == 200)
        seen += revisionOf("screen")

        assertEquals(listOf(1L, 1L, 1L, 1L), seen.zipWithNext { before, after -> after - before })
    }

    @Test
    fun `six audience calls with one base revision leave one 200 and five REVISION_MISMATCH`() {
        declareFlag("screen")
        val barrier = CyclicBarrier(6)
        val pool = Executors.newFixedThreadPool(6)
        val answers =
            try {
                (1..6).map { member ->
                    pool.submit(
                        Callable {
                            barrier.await()
                            nameUser("screen", "user-$member", 1).let { it.status() to it.code() }
                        },
                    )
                }.map { it.get() }
            } finally {
                pool.shutdownNow()
            }

        assertEquals(1, answers.count { it.first == 200 })
        assertEquals(5, answers.count { it.first == 409 && it.second == "REVISION_MISMATCH" })
        assertEquals(2L, revisionOf("screen"))
        assertEquals(
            listOf(2L),
            jdbc.sql("SELECT revision_after FROM changes WHERE app = :app AND kind = 'audience'")
                .param("app", app).query(Long::class.java).list(),
        )
    }
}
