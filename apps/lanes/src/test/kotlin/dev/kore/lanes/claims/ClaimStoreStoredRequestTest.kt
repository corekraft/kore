package dev.kore.lanes.claims

import dev.kore.lanes.flags.FlagSource
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class ClaimStoreStoredRequestTest {
    private val flagOn: FlagSource = { true }

    private fun storeOn(): ClaimStore = ClaimStore(ClaimsDatabase.migratedJdbc(), flagOn)

    @Test
    fun `returns the same refusal for a repeat of a refused request after the leaf is free`() {
        val store = storeOn()
        val holder = (store.open(11, "sbx-1", Role.WORKER, "req-holder") as ClaimOutcome.Done).claim
        assertThat(store.open(11, "sbx-2", Role.WORKER, "req-refused"))
            .isEqualTo(ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED))

        store.end(holder.key, EndReason.GIVEN_BACK)
        val repeat = store.open(11, "sbx-2", Role.WORKER, "req-refused")

        assertThat(repeat).isEqualTo(ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED))
        assertThat(store.list()).hasSize(1)
        assertThat(store.list(ClaimFilter(open = true))).isEmpty()
    }

    @Test
    fun `returns the claim another request got for a repeat after that claim ends`() {
        val store = storeOn()
        val first = (store.open(11, "sbx-1", Role.WORKER, "req-first") as ClaimOutcome.Done).claim
        assertThat(store.open(11, "sbx-1", Role.WORKER, "req-second")).isEqualTo(ClaimOutcome.Done(first))

        store.end(first.key, EndReason.MERGED)
        val repeat = store.open(11, "sbx-1", Role.WORKER, "req-second")

        assertThat(repeat).isEqualTo(ClaimOutcome.Done(store.byKey(first.key)!!))
        assertThat((repeat as ClaimOutcome.Done).claim.endReason).isEqualTo(EndReason.MERGED)
        assertThat(store.list()).hasSize(1)
        assertThat(store.list(ClaimFilter(open = true))).isEmpty()
    }

    @Test
    fun `returns the stored claim of a repeated request while another claim holds the leaf`() {
        val store = storeOn()
        val first = (store.open(11, "sbx-1", Role.WORKER, "req-first") as ClaimOutcome.Done).claim
        store.open(11, "sbx-1", Role.WORKER, "req-second")
        store.end(first.key, EndReason.GIVEN_BACK)
        val next = (store.open(11, "sbx-3", Role.WORKER, "req-third") as ClaimOutcome.Done).claim

        val repeat = store.open(11, "sbx-1", Role.WORKER, "req-second")

        assertThat(repeat).isEqualTo(ClaimOutcome.Done(store.byKey(first.key)!!))
        assertThat(store.byKey(next.key)!!.endedAt).isNull()
        assertThat(store.list(ClaimFilter(open = true, leaf = 11)).map { it.key }).containsExactly(next.key)
    }

    @Test
    fun `refuses a repeated refused request that asks for another leaf, sandbox or role`() {
        val store = storeOn()
        val holder = (store.open(11, "sbx-1", Role.WORKER, "req-holder") as ClaimOutcome.Done).claim
        store.open(11, "sbx-2", Role.WORKER, "req-refused")
        store.end(holder.key, EndReason.GIVEN_BACK)

        assertThatThrownBy { store.open(12, "sbx-2", Role.WORKER, "req-refused") }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("req-refused")
            .hasMessageContaining("leaf 11")
        assertThat(store.list()).hasSize(1)
    }

    @Test
    fun `returns the stored claim or refusal of a next-claim request for the same sandbox and role worker`() {
        val store = storeOn()
        val claim = (store.open(11, "sbx-1", Role.WORKER, "req-next-done") as ClaimOutcome.Done).claim
        assertThat(store.storedOutcomeByRequest("req-next-done", "sbx-1")).isEqualTo(ClaimOutcome.Done(claim))

        store.open(12, "sbx-2", Role.WORKER, "req-next-holder")
        assertThat(store.open(12, "sbx-1", Role.WORKER, "req-next-refused"))
            .isEqualTo(ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED))
        assertThat(store.storedOutcomeByRequest("req-next-refused", "sbx-1"))
            .isEqualTo(ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED))
    }

    @Test
    fun `returns null for a next-claim request ID it never stored`() {
        assertThat(storeOn().storedOutcomeByRequest("req-unknown", "sbx-1")).isNull()
    }

    @Test
    fun `refuses a next-claim request ID it stored for another sandbox or a role other than worker`() {
        val store = storeOn()
        store.open(11, "sbx-1", Role.WORKER, "req-next-worker")
        assertThatThrownBy { store.storedOutcomeByRequest("req-next-worker", "sbx-2") }
            .isInstanceOf(ClaimRequestIdReused::class.java)
        store.open(12, "sbx-1", Role.ENVOY, "req-next-envoy")
        assertThatThrownBy { store.storedOutcomeByRequest("req-next-envoy", "sbx-1") }
            .isInstanceOf(ClaimRequestIdReused::class.java)
    }
}
