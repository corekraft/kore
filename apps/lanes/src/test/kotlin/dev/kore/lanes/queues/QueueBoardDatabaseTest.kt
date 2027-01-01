package dev.kore.lanes.queues

import dev.kore.lanes.claims.ClaimsDatabase
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.jdbc.core.JdbcTemplate

class QueueBoardDatabaseTest {
    private val leafProducts = LeafProducts { leaf ->
        if (leaf == 11 || leaf == 12) LeafProduct.Labelled("alpha") else LeafProduct.NoLabel
    }

    @Test
    fun `answers a stale version, not a server error, to a second board that writes the same version first`() {
        val jdbc = ClaimsDatabase.migratedJdbc()

        val outcomes = raceOn(
            jdbc,
            { it.orderQueue("key-1", "alpha", listOf(11, 12), "first", 0) },
            { it.orderQueue("key-2", "alpha", listOf(12, 11), "second", 0) },
        )

        assertThat(outcomes).containsExactlyInAnyOrder(
            SetQueueOutcome.Written(ProductQueue("alpha", listOf(11, 12), 1)),
            SetQueueOutcome.StaleVersion(current = 1),
        )
        assertThat(JdbcQueueStore(jdbc).entries().filter { it.changed }).hasSize(1)
    }

    @Test
    fun `refuses a second changed row with one product and version in the database`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val store = JdbcQueueStore(jdbc)
        store.append(QueueEntry("alpha", listOf(11), "first", "key-1", 0))

        assertThatDuplicate { store.append(QueueEntry("alpha", listOf(12), "second", "key-2", 0)) }
    }

    @Test
    fun `keeps a second unchanged row with the same product and version`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val store = JdbcQueueStore(jdbc)
        store.append(QueueEntry("alpha", listOf(11), "first", "key-1", 0))

        store.append(QueueEntry("alpha", listOf(11), "repeat", "key-2", 0, changed = false))

        assertThat(store.entries()).hasSize(2)
    }

    private fun assertThatDuplicate(write: () -> Unit) {
        val failure = runCatching(write).exceptionOrNull()
        assertThat(failure).isInstanceOf(org.springframework.dao.DuplicateKeyException::class.java)
        assertThat(failure?.message).contains("queue_entries_product_version_changed")
    }

    private fun raceOn(
        jdbc: JdbcTemplate,
        first: (QueueBoard) -> SetQueueOutcome,
        second: (QueueBoard) -> SetQueueOutcome,
    ): List<SetQueueOutcome> {
        val arrived = CountDownLatch(2)
        val release = CountDownLatch(1)
        val boards = listOf(
            QueueBoard(BlockingFirstReadStore(JdbcQueueStore(jdbc), arrived, release), leafProducts),
            QueueBoard(BlockingFirstReadStore(JdbcQueueStore(jdbc), arrived, release), leafProducts),
        )
        val outcomes = CopyOnWriteArrayList<SetQueueOutcome>()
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
        private val inner: QueueStore,
        private val arrived: CountDownLatch,
        private val release: CountDownLatch,
    ) : QueueStore by inner {
        private val firstRead = AtomicBoolean(true)

        override fun entries(): List<QueueEntry> {
            val entries = inner.entries()
            if (firstRead.compareAndSet(true, false)) {
                arrived.countDown()
                release.await(5, TimeUnit.SECONDS)
            }
            return entries
        }
    }
}
