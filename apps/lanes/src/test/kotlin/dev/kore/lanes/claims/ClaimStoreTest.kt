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

class ClaimStoreTest {
    private val flagOn: FlagSource = { true }

    private fun storeOn(): ClaimStore = ClaimStore(ClaimsDatabase.migratedJdbc(), flagOn)

    @Test
    fun `opens a claim on a free leaf with an empty endedAt`() {
        val outcome = storeOn().open(11, "sbx-1", Role.WORKER, "req-1")

        val claim = (outcome as ClaimOutcome.Done).claim
        assertThat(claim.leaf).isEqualTo(11)
        assertThat(claim.sandbox).isEqualTo("sbx-1")
        assertThat(claim.role).isEqualTo(Role.WORKER)
        assertThat(claim.endedAt).isNull()
        assertThat(claim.endReason).isNull()
    }

    @Test
    fun `refuses a second open on a leaf that holds an open claim with leaf-already-claimed`() {
        val store = storeOn()
        store.open(11, "sbx-1", Role.WORKER, "req-1")

        val second = store.open(11, "sbx-2", Role.WORKER, "req-2")

        assertThat(second).isEqualTo(ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED))
        assertThat(store.list()).hasSize(1)
    }

    @Test
    fun `returns the claim of a repeated request, ended or not, and opens no new claim`() {
        val store = storeOn()
        val first = (store.open(11, "sbx-1", Role.WORKER, "req-1") as ClaimOutcome.Done).claim
        store.end(first.key, EndReason.GIVEN_BACK)

        val late = store.open(11, "sbx-1", Role.WORKER, "req-1")

        assertThat(late).isEqualTo(ClaimOutcome.Done(store.byKey(first.key)!!))
        assertThat((late as ClaimOutcome.Done).claim.endReason).isEqualTo(EndReason.GIVEN_BACK)
        assertThat(store.list()).hasSize(1)
        assertThat(store.list(ClaimFilter(open = true))).isEmpty()
    }

    @Test
    fun `lets two racing opens on one leaf give one claim and one refusal`() {
        val store = storeOn()
        val start = CyclicBarrier(2)
        val pool = Executors.newFixedThreadPool(2)
        try {
            val outcomes =
                (1..2)
                    .map { n ->
                        pool.submit(
                            Callable {
                                start.await()
                                store.open(12, "sbx-$n", Role.ENVOY, "req-race-$n")
                            }
                        )
                    }
                    .map { it.get(60, TimeUnit.SECONDS) }

            assertThat(outcomes.filterIsInstance<ClaimOutcome.Done>()).hasSize(1)
            assertThat(outcomes.filterIsInstance<ClaimOutcome.Refused>().map { it.refusal })
                .containsExactly(ClaimRefusal.LEAF_ALREADY_CLAIMED)
        } finally {
            pool.shutdownNow()
        }
    }

    @Test
    fun `lets a leaf be claimed again after its claim ends, and lists both claims`() {
        val store = storeOn()
        val first = (store.open(11, "sbx-1", Role.WORKER, "req-1") as ClaimOutcome.Done).claim
        store.end(first.key, EndReason.GIVEN_BACK)

        val second = store.open(11, "sbx-2", Role.WORKER, "req-2")

        assertThat(second).isInstanceOf(ClaimOutcome.Done::class.java)
        assertThat(store.list().map { it.key }).containsExactly(first.key, (second as ClaimOutcome.Done).claim.key)
    }

    @Test
    fun `gives two claims on two leaves the keys c-n and c-n plus one, and no key repeats`() {
        val store = storeOn()

        val first = (store.open(11, "sbx-1", Role.WORKER, "req-1") as ClaimOutcome.Done).claim
        val second = (store.open(12, "sbx-2", Role.WORKER, "req-2") as ClaimOutcome.Done).claim

        assertThat(first.key).matches("^c-[0-9]{1,10}$")
        assertThat(second.key).matches("^c-[0-9]{1,10}$")
        val n = first.key.removePrefix("c-").toLong()
        assertThat(second.key).isEqualTo("c-${n + 1}")
    }

    @Test
    fun `returns the open claim unchanged when its own sandbox and role open the same leaf again`() {
        val store = storeOn()
        val first = (store.open(11, "sbx-1", Role.WORKER, "req-1") as ClaimOutcome.Done).claim

        val again = store.open(11, "sbx-1", Role.WORKER, "req-2")

        assertThat(again).isEqualTo(ClaimOutcome.Done(first))
        assertThat(store.list()).hasSize(1)
    }

    @Test
    fun `passes on a key clash that is not a leaf clash, so its cause is not lost`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val store = ClaimStore(jdbc, flagOn)
        store.open(11, "sbx-1", Role.WORKER, "req-1")
        jdbc.execute("ALTER SEQUENCE claim_key_seq RESTART WITH 1")

        assertThatThrownBy { store.open(12, "sbx-2", Role.WORKER, "req-2") }
            .isInstanceOf(DuplicateKeyException::class.java)
    }
}
