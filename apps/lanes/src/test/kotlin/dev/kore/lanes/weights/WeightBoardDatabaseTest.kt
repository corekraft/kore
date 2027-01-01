package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditLog
import dev.kore.lanes.audit.PostgresAuditStore
import dev.kore.lanes.claims.ClaimsDatabase
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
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
import org.springframework.dao.DuplicateKeyException
import org.springframework.http.HttpStatus
import org.springframework.http.HttpStatusCode
import org.springframework.jdbc.core.JdbcTemplate

class WeightBoardDatabaseTest {
    @Test
    fun `keeps a weight and its audit entry together after a restart`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        boardOn(jdbc).setWeight("key-1", "alpha", 3, "first", 0, "caller-a")

        assertThat(PostgresWeightStore(jdbc).entries().map { it.key }).containsExactly("key-1")
        assertThat(PostgresAuditStore(jdbc).entries().map { it.key }).containsExactly("key-1")
    }

    @Test
    fun `keeps no audit entry for a weight that failed to write`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val failing = object : WeightStore by PostgresWeightStore(jdbc) {
            override fun append(entry: WeightEntry) {
                throw IllegalStateException("the weight write failed")
            }
        }
        val board =
            WeightBoard(
                failing,
                mock(OpenClaimCounter::class.java),
                auditOn(jdbc),
                mock(GitHubPort::class.java),
                DatabaseTransaction(jdbc),
            )

        assertThatThrownBy { board.setWeight("key-1", "alpha", 3, "first", 0, "caller-a") }
            .hasMessage("the weight write failed")

        assertThat(PostgresAuditStore(jdbc).entries()).isEmpty()
        assertThat(PostgresWeightStore(jdbc).entries()).isEmpty()
    }

    @Test
    fun `answers a repeat of a key after a restart as repeated, with no second audit entry`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        boardOn(jdbc).setWeight("key-1", "alpha", 3, "first", 0, "caller-a")

        val repeat = boardOn(jdbc).setWeight("key-1", "alpha", 3, "first", 0, "caller-a")

        assertThat(repeat).isEqualTo(SetWeightOutcome.Repeated)
        assertThat(PostgresAuditStore(jdbc).entries()).hasSize(1)
    }

    @Test
    fun `answers 409 to a second board with the same version on one database, not 500`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val arrived = CountDownLatch(2)
        val release = CountDownLatch(1)
        val gate = mock(BearerGate::class.java)
        given(gate.check("Bearer t", "set-weight")).willReturn(GateVerdict.Admitted("caller"))
        val flags: FlagSource = { flagName -> flagName == "lanes-weights" }
        fun controller() =
            WeightsController(
                boardOn(jdbc, BlockingFirstReadStore(PostgresWeightStore(jdbc), arrived, release)),
                gate,
                flags,
            )
        val first = controller()
        val second = controller()
        val statuses = CopyOnWriteArrayList<HttpStatusCode>()
        val failures = CopyOnWriteArrayList<Throwable>()
        val calls = listOf(
            Thread {
                runCatching {
                    first.setWeight("alpha", "Bearer t", "key-1", """{"weight":3,"reason":"first","version":0}""").statusCode
                }.onSuccess { statuses.add(it) }.onFailure { failures.add(it) }
            },
            Thread {
                runCatching {
                    second.setWeight("alpha", "Bearer t", "key-2", """{"weight":5,"reason":"second","version":0}""").statusCode
                }.onSuccess { statuses.add(it) }.onFailure { failures.add(it) }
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
        assertThat(statuses).containsExactlyInAnyOrder(HttpStatus.NO_CONTENT, HttpStatus.CONFLICT)
        assertThat(PostgresWeightStore(jdbc).entries().filter { it.changed }).hasSize(1)
        assertThat(PostgresAuditStore(jdbc).entries()).hasSize(1)
    }

    @Test
    fun `answers a stale version from the fresh state when another board writes the same version first`() {
        val jdbc = ClaimsDatabase.migratedJdbc()

        val outcomes = raceOn(
            jdbc,
            { it.setWeight("key-1", "alpha", 3, "first", 0, "caller-a") },
            { it.setWeight("key-2", "alpha", 5, "second", 0, "caller-b") },
        )

        assertThat(outcomes).containsExactlyInAnyOrder(
            SetWeightOutcome.Written,
            SetWeightOutcome.StaleVersion(current = 1),
        )
        assertThat(PostgresWeightStore(jdbc).entries()).hasSize(1)
        assertThat(PostgresAuditStore(jdbc).entries()).hasSize(1)
    }

    @Test
    fun `answers repeated when another board stores the same key, caller and content first`() {
        val jdbc = ClaimsDatabase.migratedJdbc()

        val outcomes = raceOn(
            jdbc,
            { it.setWeight("key-1", "alpha", 3, "first", 0, "caller-a") },
            { it.setWeight("key-1", "alpha", 3, "first", 0, "caller-a") },
        )

        assertThat(outcomes).containsExactlyInAnyOrder(SetWeightOutcome.Written, SetWeightOutcome.Repeated)
        assertThat(PostgresWeightStore(jdbc).entries()).hasSize(1)
        assertThat(PostgresAuditStore(jdbc).entries()).hasSize(1)
    }

    @Test
    fun `fails loudly when the unique violation is not the weight version, and keeps no audit entry`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val violation = DuplicateKeyException("duplicate key value violates unique constraint \"another_constraint\"")
        val failing = object : WeightStore by PostgresWeightStore(jdbc) {
            override fun append(entry: WeightEntry) {
                throw violation
            }
        }
        val board =
            WeightBoard(
                failing,
                mock(OpenClaimCounter::class.java),
                auditOn(jdbc),
                mock(GitHubPort::class.java),
                DatabaseTransaction(jdbc),
            )

        assertThatThrownBy { board.setWeight("key-1", "alpha", 3, "first", 0, "caller-a") }
            .isSameAs(violation)
        assertThat(PostgresWeightStore(jdbc).entries()).isEmpty()
        assertThat(PostgresAuditStore(jdbc).entries()).isEmpty()
    }

    private fun raceOn(
        jdbc: JdbcTemplate,
        first: (WeightBoard) -> SetWeightOutcome,
        second: (WeightBoard) -> SetWeightOutcome,
    ): List<SetWeightOutcome> {
        val arrived = CountDownLatch(2)
        val release = CountDownLatch(1)
        val boards = listOf(
            boardOn(jdbc, BlockingFirstReadStore(PostgresWeightStore(jdbc), arrived, release)),
            boardOn(jdbc, BlockingFirstReadStore(PostgresWeightStore(jdbc), arrived, release)),
        )
        val outcomes = CopyOnWriteArrayList<SetWeightOutcome>()
        val failures = CopyOnWriteArrayList<Throwable>()
        val calls = listOf(
            Thread {
                runCatching { first(boards[0]) }.onSuccess { outcomes.add(it) }.onFailure { failures.add(it) }
            },
            Thread {
                runCatching { second(boards[1]) }.onSuccess { outcomes.add(it) }.onFailure { failures.add(it) }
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
        return outcomes
    }

    private class BlockingFirstReadStore(
        private val inner: WeightStore,
        private val arrived: CountDownLatch,
        private val release: CountDownLatch,
    ) : WeightStore by inner {
        private val firstRead = AtomicBoolean(true)

        override fun entries(): List<WeightEntry> {
            val entries = inner.entries()
            if (firstRead.compareAndSet(true, false)) {
                arrived.countDown()
                release.await(5, TimeUnit.SECONDS)
            }
            return entries
        }
    }

    private fun boardOn(jdbc: JdbcTemplate, store: WeightStore = PostgresWeightStore(jdbc)) =
        WeightBoard(
            store,
            mock(OpenClaimCounter::class.java),
            auditOn(jdbc),
            mock(GitHubPort::class.java),
            DatabaseTransaction(jdbc),
        )

    private fun auditOn(jdbc: JdbcTemplate) =
        AuditLog(PostgresAuditStore(jdbc), Clock.systemUTC())
}
