package dev.kore.lanes.wayfinder

import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.Collections
import java.util.concurrent.CountDownLatch
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class ChangeLogTest {
    private val clock = Clock.fixed(Instant.parse("2027-01-02T10:00:00Z"), ZoneOffset.UTC)

    @Test
    fun `gives versions 1 and 2 to two writers that append at the same time`() {
        val log = InMemoryChangeLog(clock)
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
    fun `gives the versions 1, 2 and 3 with no gap and names 3 as the last version`() {
        val log = InMemoryChangeLog(clock)
        repeat(3) { log.append("goal", emptyMap(), "caller") }

        assertThat(log.read(upToVersion = 3).map { it.version }).containsExactly(1L, 2L, 3L)
        assertThat(log.lastVersion()).isEqualTo(3L)
    }

    @Test
    fun `reads only the changes up to the version it is given`() {
        val log = InMemoryChangeLog(clock)
        repeat(3) { log.append("goal", emptyMap(), "caller") }

        assertThat(log.read(upToVersion = 2).map { it.version }).containsExactly(1L, 2L)
    }

    @Test
    fun `gives version 0 as the last version of an empty log`() {
        assertThat(InMemoryChangeLog(clock).lastVersion()).isEqualTo(0L)
    }

    @Test
    fun `refuses to append when no database is set, and names spring datasource url to set`() {
        assertThatThrownBy { NoDatabaseChangeLog().append("goal", emptyMap(), "caller") }
            .isInstanceOf(ChangeLogUnavailable::class.java)
            .hasMessageContaining("spring.datasource.url")
    }

    @Test
    fun `keeps the kind, the body, the caller and the time of each change`() {
        val stored = InMemoryChangeLog(clock).append("goal", mapOf("title" to "first"), "owner")

        assertThat(stored)
            .isEqualTo(StoredChange(1L, "goal", mapOf("title" to "first"), "owner", "2027-01-02T10:00:00Z"))
    }
}
