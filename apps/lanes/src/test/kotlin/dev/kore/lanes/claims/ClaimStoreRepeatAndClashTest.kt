package dev.kore.lanes.claims

import dev.kore.lanes.flags.FlagSource
import java.util.concurrent.Callable
import java.util.concurrent.CyclicBarrier
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.dao.DuplicateKeyException

class ClaimStoreRepeatAndClashTest {
    private val flagOn: FlagSource = { true }

    @Test
    fun `returns the open claim unchanged when its own sandbox and role open the same leaf again`() {
        val store = ClaimStore(ClaimsDatabase.migratedJdbc(), flagOn)
        val first = (store.open(11, "sbx-1", Role.WORKER, "req-1", "holder") as ClaimOutcome.Done).claim

        val again = store.open(11, "sbx-1", Role.WORKER, "req-2", "holder")

        assertThat(again).isEqualTo(ClaimOutcome.Done(first))
        assertThat(store.list()).hasSize(1)
    }

    @Test
    fun `passes on a key clash that is not a leaf clash, so its cause is not lost`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val store = ClaimStore(jdbc, flagOn)
        store.open(11, "sbx-1", Role.WORKER, "req-1", "holder")
        jdbc.execute("ALTER SEQUENCE claim_key_seq RESTART WITH 1")

        assertThatThrownBy { store.open(12, "sbx-2", Role.WORKER, "req-2", "holder") }
            .isInstanceOf(DuplicateKeyException::class.java)
    }

    @Test
    fun `lets two racing opens with one request ID on two leaves give one claim and refuse the other`() {
        val store = ClaimStore(ClaimsDatabase.migratedJdbc(), flagOn)
        val start = CyclicBarrier(2)
        val pool = Executors.newFixedThreadPool(2)
        try {
            val results =
                (11..12)
                    .map { leaf -> pool.submit(Callable { start.await(); runCatching { store.open(leaf, "sbx-$leaf", Role.WORKER, "req-same", "holder") } }) }
                    .map { it.get(60, TimeUnit.SECONDS) }

            assertThat(results.count { it.isSuccess }).isEqualTo(1)
            assertThat(results.count { it.exceptionOrNull() is IllegalArgumentException }).isEqualTo(1)
            assertThat(store.list()).hasSize(1)
        } finally {
            pool.shutdownNow()
        }
    }
}
