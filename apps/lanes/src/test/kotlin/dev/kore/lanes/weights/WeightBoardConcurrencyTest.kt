package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditLog
import dev.kore.lanes.audit.InMemoryAuditStore
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.concurrent.CountDownLatch
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class WeightBoardConcurrencyTest {
    private val now = Instant.parse("2026-12-23T12:00:00Z")

    @Test
    fun `writes one audit entry when two identical calls arrive at the same time`() {
        repeat(500) { round ->
            val audits = InMemoryAuditStore()
            val board = WeightBoard(InMemoryWeightStore(), ZeroOpenClaimCounter(), AuditLog(audits, Clock.fixed(now, ZoneOffset.UTC)))
            val start = CountDownLatch(1)
            val callers = List(2) { Thread { start.await(); board.setWeight("alpha", 3, "owner sets alpha $round") } }
            callers.forEach { it.start() }
            start.countDown()
            callers.forEach { it.join() }

            assertThat(audits.entries()).hasSize(1)
        }
    }
}
