package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditEntry
import dev.kore.lanes.audit.AuditLog
import dev.kore.lanes.audit.AuditStore
import dev.kore.lanes.audit.PostgresAuditStore
import dev.kore.lanes.claims.ClaimsDatabase
import dev.kore.lanes.github.GitHubResult
import java.time.Clock
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.springframework.jdbc.core.JdbcTemplate

class SlotBoardDatabaseTest {
    @Test
    fun `keeps the slot total, its key and its version after a restart`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        boardOn(jdbc).setSlots("key-1", 4, "owner sets four", 0, "caller-a")

        val afterRestart = boardOn(jdbc)

        assertThat(PostgresSlotStore(jdbc).entries().map { it.key }).containsExactly("key-1")
        assertThat(afterRestart.getSlots()).isEqualTo(
            GetSlotsOutcome.Done(SlotView(total = 4, usedByWorkers = 0, version = 1)),
        )
        assertThat(afterRestart.setSlots("key-1", 4, "owner sets four", 0, "caller-a"))
            .isEqualTo(SetSlotsOutcome.Repeated)
    }

    @Test
    fun `keeps no audit entry and no slot change when the slot write fails`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val failing = object : SlotStore by PostgresSlotStore(jdbc) {
            override fun append(entry: SlotEntry) {
                throw IllegalStateException("the slot write failed")
            }
        }

        assertThatThrownBy { boardOn(jdbc, store = failing).setSlots("key-1", 4, "owner sets four", 0, "caller-a") }
            .hasMessage("the slot write failed")

        assertThat(PostgresAuditStore(jdbc).entries()).isEmpty()
        assertThat(PostgresSlotStore(jdbc).entries()).isEmpty()
    }

    @Test
    fun `keeps no slot change when its audit entry fails to write`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val failingAudit = object : AuditStore by PostgresAuditStore(jdbc) {
            override fun append(entry: AuditEntry) {
                throw IllegalStateException("the audit write failed")
            }
        }

        assertThatThrownBy {
            boardOn(jdbc, audit = AuditLog(failingAudit, Clock.systemUTC()))
                .setSlots("key-1", 4, "owner sets four", 0, "caller-a")
        }.hasMessage("the audit write failed")

        assertThat(PostgresAuditStore(jdbc).entries()).isEmpty()
        assertThat(PostgresSlotStore(jdbc).entries()).isEmpty()
    }

    @Test
    fun `answers a stale version, not a success, to a second board that writes the same version first`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val arrived = CountDownLatch(2)
        val release = CountDownLatch(1)
        val boards = listOf(
            boardOn(jdbc, store = BlockingFirstReadSlotStore(PostgresSlotStore(jdbc), arrived, release)),
            boardOn(jdbc, store = BlockingFirstReadSlotStore(PostgresSlotStore(jdbc), arrived, release)),
        )
        val outcomes = CopyOnWriteArrayList<SetSlotsOutcome>()
        val failures = CopyOnWriteArrayList<Throwable>()
        val calls = listOf(
            Thread {
                runCatching { boards[0].setSlots("key-1", 4, "first", 0, "caller-a") }
                    .onSuccess { outcomes.add(it) }.onFailure { failures.add(it) }
            },
            Thread {
                runCatching { boards[1].setSlots("key-2", 7, "second", 0, "caller-b") }
                    .onSuccess { outcomes.add(it) }.onFailure { failures.add(it) }
            },
        )
        calls.forEach { it.isDaemon = true }
        try {
            calls.forEach { it.start() }
            assertThat(arrived.await(5, TimeUnit.SECONDS)).isTrue()
        } finally {
            release.countDown()
            calls.forEach { it.join(5000) }
        }

        assertThat(failures).isEmpty()
        assertThat(outcomes).containsExactlyInAnyOrder(SetSlotsOutcome.Written, SetSlotsOutcome.StaleVersion(current = 1))
        assertThat(PostgresSlotStore(jdbc).entries().filter { it.changed }).hasSize(1)
        assertThat(PostgresAuditStore(jdbc).entries()).hasSize(1)
    }

    private class BlockingFirstReadSlotStore(
        private val inner: SlotStore,
        private val arrived: CountDownLatch,
        private val release: CountDownLatch,
    ) : SlotStore by inner {
        private val firstRead = AtomicBoolean(true)

        override fun entries(): List<SlotEntry> {
            val entries = inner.entries()
            if (firstRead.compareAndSet(true, false)) {
                arrived.countDown()
                release.await(5, TimeUnit.SECONDS)
            }
            return entries
        }
    }

    private fun boardOn(
        jdbc: JdbcTemplate,
        store: SlotStore = PostgresSlotStore(jdbc),
        audit: AuditLog = AuditLog(PostgresAuditStore(jdbc), Clock.systemUTC()),
    ): SlotBoard {
        val claims = mock(OpenClaimCounter::class.java)
        given(claims.openWorkerClaimCount()).willReturn(GitHubResult.Done(0))
        return SlotBoard(store, claims, audit, DatabaseTransaction(jdbc))
    }
}
